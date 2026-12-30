param(
    [int]$Port = 3650,
    [switch]$OpenBrowser
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

Add-Type -AssemblyName System.Web
Add-Type -AssemblyName System.Web.Extensions

$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$PublicDir = [System.IO.Path]::GetFullPath((Join-Path $RootDir "public"))
$UploadsDir = [System.IO.Path]::GetFullPath((Join-Path $PublicDir "uploads"))
$DataDir = [System.IO.Path]::GetFullPath((Join-Path $RootDir "data"))
$DbPath = Join-Path $DataDir "salon-db.json"
$AuthPath = Join-Path $DataDir "admin-auth.json"
$UsersPath = Join-Path $DataDir "users.json"

foreach ($dir in @($PublicDir, $UploadsDir, $DataDir)) {
    if (-not (Test-Path $dir)) {
        New-Item -ItemType Directory -Path $dir -Force | Out-Null
    }
}

$script:JsonSerializer = New-Object System.Web.Script.Serialization.JavaScriptSerializer
$script:JsonSerializer.MaxJsonLength = 52428800
$script:Sessions = @{}
$script:UserSessions = @{}
$script:LoginAttempts = @{}
$script:SessionCookieName = "salon365_session"
$script:UserCookieName = "salon365_user_session"
$script:SessionDurationHours = 24
$script:MaxUploadBytes = 5 * 1024 * 1024
$script:LockObj = New-Object object

$script:MimeTypes = @{
    ".html" = "text/html; charset=utf-8"
    ".htm"  = "text/html; charset=utf-8"
    ".css"  = "text/css; charset=utf-8"
    ".js"   = "application/javascript; charset=utf-8"
    ".mjs"  = "application/javascript; charset=utf-8"
    ".json" = "application/json; charset=utf-8"
    ".png"  = "image/png"
    ".jpg"  = "image/jpeg"
    ".jpeg" = "image/jpeg"
    ".webp" = "image/webp"
    ".gif"  = "image/gif"
    ".svg"  = "image/svg+xml"
    ".ico"  = "image/x-icon"
    ".woff" = "font/woff"
    ".woff2"= "font/woff2"
    ".ttf"  = "font/ttf"
    ".xml"  = "application/xml; charset=utf-8"
    ".txt"  = "text/plain; charset=utf-8"
}

function Write-Utf8NoBom {
    param([string]$Path, [string]$Content)
    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    $tmp = "$Path.tmp"
    [System.IO.File]::WriteAllText($tmp, $Content, $utf8NoBom)
    Move-Item -Path $tmp -Destination $Path -Force
}

function New-RandomToken {
    param([int]$ByteCount = 32)
    $bytes = New-Object byte[] $ByteCount
    $rng = [System.Security.Cryptography.RNGCryptoServiceProvider]::Create()
    try {
        $rng.GetBytes($bytes)
    } finally {
        $rng.Dispose()
    }
    $b64 = [Convert]::ToBase64String($bytes)
    return $b64.Replace('+', '-').Replace('/', '_').TrimEnd('=')
}

function New-PasswordHash {
    param(
        [string]$Password,
        [byte[]]$Salt = $null,
        [int]$Iterations = 100000
    )
    if ($null -eq $Salt) {
        $Salt = New-Object byte[] 16
        $rng = [System.Security.Cryptography.RNGCryptoServiceProvider]::Create()
        try {
            $rng.GetBytes($Salt)
        } finally {
            $rng.Dispose()
        }
    }
    $pbkdf2 = New-Object System.Security.Cryptography.Rfc2898DeriveBytes($Password, $Salt, $Iterations)
    try {
        $hashBytes = $pbkdf2.GetBytes(32)
    } finally {
        $pbkdf2.Dispose()
    }
    return @{
        salt       = [Convert]::ToBase64String($Salt)
        hash       = [Convert]::ToBase64String($hashBytes)
        iterations = $Iterations
    }
}

function Test-ConstantTimeEqual {
    param([byte[]]$A, [byte[]]$B)
    if ($null -eq $A -or $null -eq $B -or $A.Length -ne $B.Length) {
        return $false
    }
    $diff = 0
    for ($i = 0; $i -lt $A.Length; $i++) {
        $diff = $diff -bor ($A[$i] -bxor $B[$i])
    }
    return ($diff -eq 0)
}

function Test-Password {
    param([string]$Password, $AuthRecord)
    if ([string]::IsNullOrEmpty($Password) -or $null -eq $AuthRecord) {
        return $false
    }
    $salt = [Convert]::FromBase64String([string]$AuthRecord.salt)
    $expected = [Convert]::FromBase64String([string]$AuthRecord.hash)
    $iterations = [int]$AuthRecord.iterations
    $pbkdf2 = New-Object System.Security.Cryptography.Rfc2898DeriveBytes($Password, $salt, $iterations)
    try {
        $actual = $pbkdf2.GetBytes($expected.Length)
    } finally {
        $pbkdf2.Dispose()
    }
    return (Test-ConstantTimeEqual -A $actual -B $expected)
}

function Initialize-AdminAuth {
    if (-not (Test-Path $AuthPath)) {
        $hashed = New-PasswordHash -Password "Salon365@Admin"
        $authData = @{
            username             = "admin"
            salt                 = $hashed.salt
            hash                 = $hashed.hash
            iterations           = $hashed.iterations
            usingDefaultPassword = $true
            updatedAt            = (Get-Date).ToUniversalTime().ToString("o")
        }
        $json = $script:JsonSerializer.Serialize($authData)
        Write-Utf8NoBom -Path $AuthPath -Content $json
        Write-Host "[Auth] Initialized default admin account in data/admin-auth.json (user: admin)" -ForegroundColor Yellow
    }
}

function Read-AdminAuth {
    if (-not (Test-Path $AuthPath)) {
        Initialize-AdminAuth
    }
    $raw = [System.IO.File]::ReadAllText($AuthPath, [System.Text.Encoding]::UTF8)
    return $script:JsonSerializer.DeserializeObject($raw)
}

function Read-Users {
    [System.Threading.Monitor]::Enter($script:LockObj)
    try {
        if (-not (Test-Path $UsersPath)) {
            $empty = New-Object 'System.Collections.Generic.List[object]'
            return ,$empty
        }
        $raw = [System.IO.File]::ReadAllText($UsersPath, [System.Text.Encoding]::UTF8)
        if ([string]::IsNullOrWhiteSpace($raw)) {
            $empty = New-Object 'System.Collections.Generic.List[object]'
            return ,$empty
        }
        $parsed = $script:JsonSerializer.DeserializeObject($raw)
        $list = ConvertTo-PlainList $parsed
        return ,$list
    } finally {
        [System.Threading.Monitor]::Exit($script:LockObj)
    }
}

function Write-Users {
    param($Users)
    [System.Threading.Monitor]::Enter($script:LockObj)
    try {
        $json = ConvertTo-Json -InputObject $Users -Depth 10 -Compress
        if (-not $json.StartsWith("[")) { $json = "[$json]" }
        Write-Utf8NoBom -Path $UsersPath -Content $json
    } finally {
        [System.Threading.Monitor]::Exit($script:LockObj)
    }
}

function Get-ActiveUserSession {
    param($Request)
    $token = $null
    $userHdr = $Request.Headers["X-User-Token"]
    if (-not [string]::IsNullOrWhiteSpace($userHdr)) {
        $token = $userHdr.Trim()
    } else {
        $cookie = $Request.Cookies[$script:UserCookieName]
        if ($null -ne $cookie -and -not [string]::IsNullOrWhiteSpace($cookie.Value)) {
            $token = $cookie.Value
        }
    }
    if ([string]::IsNullOrWhiteSpace($token)) { return $null }
    if (-not $script:UserSessions.ContainsKey($token)) { return $null }
    $sess = $script:UserSessions[$token]
    if ((Get-Date).ToUniversalTime() -gt $sess.expiresAt) {
        $script:UserSessions.Remove($token)
        return $null
    }
    return @{ token = $token; session = $sess }
}

function To-PublicUser {
    param($User)
    return @{
        id        = [string](Get-FieldValue $User "id" "")
        name      = [string](Get-FieldValue $User "name" "")
        phone     = [string](Get-FieldValue $User "phone" "")
        email     = [string](Get-FieldValue $User "email" "")
        createdAt = [string](Get-FieldValue $User "createdAt" "")
    }
}

function Read-Db {
    [System.Threading.Monitor]::Enter($script:LockObj)
    try {
        if (-not (Test-Path $DbPath)) {
            throw "Database file not found: $DbPath"
        }
        $raw = [System.IO.File]::ReadAllText($DbPath, [System.Text.Encoding]::UTF8)
        return $script:JsonSerializer.DeserializeObject($raw)
    } finally {
        [System.Threading.Monitor]::Exit($script:LockObj)
    }
}

function Write-Db {
    param($Db)
    [System.Threading.Monitor]::Enter($script:LockObj)
    try {
        $json = ConvertTo-Json -InputObject $Db -Depth 15 -Compress
        Write-Utf8NoBom -Path $DbPath -Content $json
    } finally {
        [System.Threading.Monitor]::Exit($script:LockObj)
    }
}

function Get-FieldValue {
    param($Dict, [string]$Key, $Default = $null)
    if ($null -eq $Dict) { return $Default }
    if ($Dict.ContainsKey($Key)) { return $Dict[$Key] }
    return $Default
}

function Get-StringVal {
    param($Dict, [string]$Key, [string]$Default = "", [int]$MaxLen = 2000)
    $val = Get-FieldValue -Dict $Dict -Key $Key -Default $null
    if ($null -eq $val) { return $Default }
    $str = ([string]$val).Trim()
    if ($str.Length -gt $MaxLen) {
        $str = $str.Substring(0, $MaxLen)
    }
    return $str
}

function Send-ResponseBytes {
    param(
        $Response,
        [int]$StatusCode,
        [string]$ContentType,
        [byte[]]$Bytes,
        [hashtable]$Headers = @{},
        [bool]$HeadOnly = $false
    )
    $Response.StatusCode = $StatusCode
    $Response.ContentType = $ContentType
    $Response.Headers.Add("X-Content-Type-Options", "nosniff")
    $Response.Headers.Add("X-Frame-Options", "SAMEORIGIN")
    $Response.Headers.Add("Referrer-Policy", "strict-origin-when-cross-origin")
    foreach ($k in $Headers.Keys) {
        $Response.Headers.Add($k, [string]$Headers[$k])
    }
    $Response.ContentLength64 = $Bytes.Length
    if (-not $HeadOnly -and $Bytes.Length -gt 0) {
        $Response.OutputStream.Write($Bytes, 0, $Bytes.Length)
    }
    $Response.OutputStream.Close()
}

function Send-Json {
    param(
        $Response,
        [int]$StatusCode,
        $Payload,
        [hashtable]$Headers = @{}
    )
    $json = ConvertTo-Json -InputObject $Payload -Depth 15 -Compress
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
    $hdrs = @{ "Cache-Control" = "no-store" }
    foreach ($k in $Headers.Keys) { $hdrs[$k] = $Headers[$k] }
    Send-ResponseBytes -Response $Response -StatusCode $StatusCode -ContentType "application/json; charset=utf-8" -Bytes $bytes -Headers $hdrs
}

function Read-RequestJson {
    param($Request)
    if ($Request.ContentLength64 -gt 12582912) {
        throw "PAYLOAD_TOO_LARGE"
    }
    $reader = New-Object System.IO.StreamReader($Request.InputStream, [System.Text.Encoding]::UTF8)
    try {
        $body = $reader.ReadToEnd()
    } finally {
        $reader.Dispose()
    }
    if ([string]::IsNullOrWhiteSpace($body)) {
        return @{}
    }
    $parsed = $script:JsonSerializer.DeserializeObject($body)
    if ($null -eq $parsed) { return @{} }
    return $parsed
}

function Get-RequestToken {
    param($Request)
    $authHeader = $Request.Headers["Authorization"]
    if (-not [string]::IsNullOrWhiteSpace($authHeader) -and $authHeader.StartsWith("Bearer ")) {
        return $authHeader.Substring(7).Trim()
    }
    $cookie = $Request.Cookies[$script:SessionCookieName]
    if ($null -ne $cookie -and -not [string]::IsNullOrWhiteSpace($cookie.Value)) {
        return $cookie.Value
    }
    return $null
}

function Get-ActiveSession {
    param($Request)
    $token = Get-RequestToken -Request $Request
    if ([string]::IsNullOrWhiteSpace($token)) { return $null }
    if (-not $script:Sessions.ContainsKey($token)) { return $null }
    $sess = $script:Sessions[$token]
    if ((Get-Date).ToUniversalTime() -gt $sess.expiresAt) {
        $script:Sessions.Remove($token)
        return $null
    }
    return @{ token = $token; session = $sess }
}

function Test-SameOrigin {
    param($Request)
    $origin = $Request.Headers["Origin"]
    if ([string]::IsNullOrWhiteSpace($origin)) { return $true }
    try {
        $uri = [Uri]$origin
        if ($uri.Host -eq "127.0.0.1" -or $uri.Host -eq "localhost") {
            return $true
        }
    } catch {
        return $false
    }
    return $false
}

function New-BookingCode {
    param($ExistingAppointments)
    $existing = @{}
    foreach ($a in $ExistingAppointments) {
        if ($a.ContainsKey("bookingCode")) {
            $existing[[string]$a["bookingCode"]] = $true
        }
    }
    $rng = New-Object System.Random
    for ($i = 0; $i -lt 50; $i++) {
        $code = "365-" + $rng.Next(1000, 9999)
        if (-not $existing.ContainsKey($code)) { return $code }
    }
    return "365-" + ([DateTimeOffset]::UtcNow.ToUnixTimeSeconds() % 100000)
}

function New-UniqueId {
    param([string]$Prefix)
    return ($Prefix + "-" + ([Guid]::NewGuid().ToString("N").Substring(0, 10)))
}

function Test-SafeImageUrl {
    param([string]$Url)
    if ([string]::IsNullOrWhiteSpace($Url)) { return $false }
    if ($Url.StartsWith("/") -and -not $Url.StartsWith("//")) { return $true }
    if ($Url.StartsWith("https://") -or $Url.StartsWith("http://")) { return $true }
    return $false
}

function ConvertTo-PlainList {
    param($Items)
    $list = New-Object System.Collections.Generic.List[object]
    if ($null -eq $Items) { return ,$list }
    foreach ($item in $Items) {
        if ($item -is [System.Management.Automation.PSObject]) {
            $list.Add($item.BaseObject)
        } else {
            $list.Add($item)
        }
    }
    return ,$list
}

function ConvertTo-PlainObj {
    param($Obj)
    if ($Obj -is [System.Management.Automation.PSObject]) {
        return $Obj.BaseObject
    }
    return $Obj
}

function Build-CustomerSummaries {
    param($Appointments, $Services)
    $priceMap = @{}
    foreach ($rawS in $Services) {
        $s = ConvertTo-PlainObj $rawS
        $priceMap[[string]$s["name"]] = [double](Get-FieldValue $s "price" 0)
    }
    $map = @{}
    foreach ($rawA in $Appointments) {
        $a = ConvertTo-PlainObj $rawA
        $phone = ([string](Get-FieldValue $a "phone" "")).Trim()
        $email = ([string](Get-FieldValue $a "email" "")).Trim().ToLowerInvariant()
        $key = if ($phone) { "p:$phone" } elseif ($email) { "e:$email" } else { "i:" + [string](Get-FieldValue $a "id" "") }
        if (-not $map.ContainsKey($key)) {
            $map[$key] = @{
                key            = $key
                name           = [string](Get-FieldValue $a "name" "Guest")
                phone          = $phone
                email          = [string](Get-FieldValue $a "email" "")
                totalVisits    = 0
                confirmed      = 0
                lastDate       = ""
                lastService    = ""
                estimatedSpend = 0
                services       = New-Object 'System.Collections.Generic.List[string]'
            }
        }
        $cust = $map[$key]
        $cust.totalVisits++
        $st = [string](Get-FieldValue $a "status" "pending")
        if ($st -eq "confirmed" -or $st -eq "completed") {
            $cust.confirmed++
            $svcName = [string](Get-FieldValue $a "service" "")
            if ($priceMap.ContainsKey($svcName)) {
                $cust.estimatedSpend += $priceMap[$svcName]
            } else {
                $cust.estimatedSpend += [double](Get-FieldValue $a "estimatedPrice" 0)
            }
        }
        $dt = [string](Get-FieldValue $a "date" "")
        if ($dt -ge $cust.lastDate) {
            $cust.lastDate = $dt
            $cust.lastService = [string](Get-FieldValue $a "service" "")
        }
        $svcLabel = [string](Get-FieldValue $a "service" "")
        if ($svcLabel -and -not $cust.services.Contains($svcLabel)) {
            $cust.services.Add($svcLabel)
        }
    }
    $out = New-Object 'System.Collections.Generic.List[object]'
    foreach ($val in $map.Values) {
        $svcOut = New-Object 'System.Collections.Generic.List[string]'
        foreach ($sn in $val.services) { $svcOut.Add([string]$sn) }
        $out.Add(@{
            key            = [string]$val.key
            name           = [string]$val.name
            phone          = [string]$val.phone
            email          = [string]$val.email
            totalVisits    = [int]$val.totalVisits
            confirmed      = [int]$val.confirmed
            lastDate       = [string]$val.lastDate
            lastService    = [string]$val.lastService
            estimatedSpend = [double]$val.estimatedSpend
            services       = $svcOut
        })
    }
    return ,$out
}

function Serve-StaticFile {
    param($Response, [string]$RequestPath, [bool]$HeadOnly = $false)
    $rel = $RequestPath.TrimStart('/')
    if ([string]::IsNullOrEmpty($rel)) {
        $rel = "index.html"
    } elseif ($rel -eq "admin" -or $rel -eq "admin/") {
        $rel = "admin.html"
    }
    $rel = $rel.Replace('/', [System.IO.Path]::DirectorySeparatorChar)
    $fullPath = [System.IO.Path]::GetFullPath((Join-Path $PublicDir $rel))
    $publicPrefix = $PublicDir.TrimEnd([System.IO.Path]::DirectorySeparatorChar) + [System.IO.Path]::DirectorySeparatorChar
    if (-not $fullPath.StartsWith($publicPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
        Send-Json -Response $Response -StatusCode 403 -Payload @{ error = "Forbidden" }
        return
    }
    if (-not (Test-Path $fullPath -PathType Leaf)) {
        Send-Json -Response $Response -StatusCode 404 -Payload @{ error = "Not found" }
        return
    }
    $ext = [System.IO.Path]::GetExtension($fullPath).ToLowerInvariant()
    $mime = if ($script:MimeTypes.ContainsKey($ext)) { $script:MimeTypes[$ext] } else { "application/octet-stream" }
    $bytes = [System.IO.File]::ReadAllBytes($fullPath)
    $headers = @{}
    if ($ext -in @(".png", ".jpg", ".jpeg", ".webp", ".gif", ".woff2", ".ico")) {
        $headers["Cache-Control"] = "public, max-age=86400"
    } else {
        $headers["Cache-Control"] = "no-cache"
    }
    Send-ResponseBytes -Response $Response -StatusCode 200 -ContentType $mime -Bytes $bytes -Headers $headers -HeadOnly $HeadOnly
}

function Handle-ApiRequest {
    param($Context, [string]$Method, [string]$Path)
    $Req = $Context.Request
    $Res = $Context.Response

    if ($Method -eq "OPTIONS") {
        $Res.StatusCode = 204
        $Res.OutputStream.Close()
        return
    }

    if ($Method -eq "GET" -and $Path -eq "/api/health") {
        Send-Json -Response $Res -StatusCode 200 -Payload @{
            ok      = $true
            service = "365 Days Salon API"
            time    = (Get-Date).ToUniversalTime().ToString("o")
        }
        return
    }

    if ($Method -eq "GET" -and $Path -eq "/api/public/data") {
        $db = Read-Db
        $activeServices = New-Object 'System.Collections.Generic.List[object]'
        foreach ($rawS in $db["services"]) {
            $s = ConvertTo-PlainObj $rawS
            if ([bool](Get-FieldValue $s "active" $true)) {
                $activeServices.Add($s)
            }
        }
        $publicGallery = ConvertTo-PlainList $db["gallery"]
        $publicReviews = New-Object 'System.Collections.Generic.List[object]'
        foreach ($rawR in $db["reviews"]) {
            $r = ConvertTo-PlainObj $rawR
            if ([bool](Get-FieldValue $r "visible" $true)) {
                $publicReviews.Add($r)
            }
        }
        Send-Json -Response $Res -StatusCode 200 -Payload @{
            services = $activeServices
            gallery  = $publicGallery
            reviews  = $publicReviews
            settings = (ConvertTo-PlainObj $db["settings"])
        }
        return
    }

    if ($Method -eq "POST" -and $Path -eq "/api/appointments") {
        $body = Read-RequestJson -Request $Req
        $name    = Get-StringVal $body "name" "" 120
        $phone   = Get-StringVal $body "phone" "" 32
        $email   = Get-StringVal $body "email" "" 160
        $service = Get-StringVal $body "service" "" 120
        $date    = Get-StringVal $body "date" "" 20
        $time    = Get-StringVal $body "time" "" 20
        $message = Get-StringVal $body "message" "" 1000

        if ($name.Length -lt 2) {
            Send-Json -Response $Res -StatusCode 400 -Payload @{ error = "Please enter your full name." }
            return
        }
        if (($phone -replace '\D', '').Length -lt 7) {
            Send-Json -Response $Res -StatusCode 400 -Payload @{ error = "Please enter a valid mobile number." }
            return
        }
        if ($email -notmatch '^[^@\s]+@[^@\s]+\.[^@\s]+$') {
            Send-Json -Response $Res -StatusCode 400 -Payload @{ error = "Please enter a valid email address." }
            return
        }
        if ([string]::IsNullOrWhiteSpace($service)) {
            Send-Json -Response $Res -StatusCode 400 -Payload @{ error = "Please select a service." }
            return
        }
        if ($date -notmatch '^\d{4}-\d{2}-\d{2}$') {
            Send-Json -Response $Res -StatusCode 400 -Payload @{ error = "Please select a valid preferred date." }
            return
        }
        if ([string]::IsNullOrWhiteSpace($time)) {
            Send-Json -Response $Res -StatusCode 400 -Payload @{ error = "Please select a preferred time." }
            return
        }

        $db = Read-Db
        $estPrice = 0
        foreach ($svc in $db["services"]) {
            if ([string]$svc["name"] -eq $service) {
                $estPrice = [double](Get-FieldValue $svc "price" 0)
                break
            }
        }
        $appts = New-Object System.Collections.ArrayList
        foreach ($existing in $db["appointments"]) { [void]$appts.Add($existing) }

        $activeUser = Get-ActiveUserSession -Request $Req
        $linkedUserId = if ($null -ne $activeUser) { [string]$activeUser.session.userId } else { "" }

        $newAppt = @{
            id             = New-UniqueId "apt"
            bookingCode    = New-BookingCode -ExistingAppointments $appts
            userId         = $linkedUserId
            name           = $name
            phone          = $phone
            email          = $email
            service        = $service
            estimatedPrice = $estPrice
            date           = $date
            time           = $time
            message        = $message
            status         = "pending"
            adminNotes     = ""
            createdAt      = (Get-Date).ToUniversalTime().ToString("o")
        }
        [void]$appts.Add($newAppt)
        $db["appointments"] = @($appts)
        Write-Db -Db $db

        Send-Json -Response $Res -StatusCode 201 -Payload @{
            ok          = $true
            message     = "Your appointment request has been received!"
            appointment = $newAppt
        }
        return
    }

    if ($Method -eq "POST" -and $Path -eq "/api/reviews") {
        $body = Read-RequestJson -Request $Req
        $name    = Get-StringVal $body "name" "" 100
        $service = Get-StringVal $body "service" "Salon Visit" 100
        $comment = Get-StringVal $body "comment" "" 600
        $ratingRaw = Get-FieldValue $body "rating" 5
        $rating = [Math]::Max(1, [Math]::Min(5, [int]$ratingRaw))
        if ($name.Length -lt 2 -or $comment.Length -lt 8) {
            Send-Json -Response $Res -StatusCode 400 -Payload @{ error = "Please provide your name and a short review." }
            return
        }
        $db = Read-Db
        $list = New-Object System.Collections.ArrayList
        foreach ($r in $db["reviews"]) { [void]$list.Add($r) }
        $newRev = @{
            id        = New-UniqueId "rev"
            name      = $name
            service   = $service
            rating    = $rating
            comment   = $comment
            date      = (Get-Date).ToString("yyyy-MM-dd")
            visible   = $true
            createdAt = (Get-Date).ToUniversalTime().ToString("o")
        }
        [void]$list.Add($newRev)
        $db["reviews"] = @($list)
        Write-Db -Db $db
        Send-Json -Response $Res -StatusCode 201 -Payload @{ ok = $true; review = $newRev }
        return
    }

    # --- Customer User Accounts ---
    if ($Method -eq "GET" -and $Path -eq "/api/user/me") {
        $active = Get-ActiveUserSession -Request $Req
        if ($null -eq $active) {
            Send-Json -Response $Res -StatusCode 200 -Payload @{ authenticated = $false }
            return
        }
        $users = Read-Users
        $found = $null
        foreach ($u in $users) {
            if ([string](Get-FieldValue $u "id" "") -eq $active.session.userId) {
                $found = $u
                break
            }
        }
        if ($null -eq $found) {
            $script:UserSessions.Remove($active.token)
            Send-Json -Response $Res -StatusCode 200 -Payload @{ authenticated = $false }
            return
        }
        Send-Json -Response $Res -StatusCode 200 -Payload @{
            authenticated = $true
            user          = (To-PublicUser $found)
        }
        return
    }

    if ($Method -eq "POST" -and $Path -eq "/api/user/register") {
        if (-not (Test-SameOrigin -Request $Req)) {
            Send-Json -Response $Res -StatusCode 403 -Payload @{ error = "Invalid request origin." }
            return
        }
        $body = Read-RequestJson -Request $Req
        $name     = Get-StringVal $body "name" "" 120
        $phone    = Get-StringVal $body "phone" "" 32
        $email    = (Get-StringVal $body "email" "" 160).ToLowerInvariant()
        $password = [string](Get-FieldValue $body "password" "")

        if ($name.Length -lt 2) {
            Send-Json -Response $Res -StatusCode 400 -Payload @{ error = "Please enter your full name." }
            return
        }
        if (($phone -replace '\D', '').Length -lt 7) {
            Send-Json -Response $Res -StatusCode 400 -Payload @{ error = "Please enter a valid mobile number." }
            return
        }
        if ($email -notmatch '^[^@\s]+@[^@\s]+\.[^@\s]+$') {
            Send-Json -Response $Res -StatusCode 400 -Payload @{ error = "Please enter a valid email address." }
            return
        }
        if ($password.Length -lt 6) {
            Send-Json -Response $Res -StatusCode 400 -Payload @{ error = "Password must be at least 6 characters long." }
            return
        }

        $users = Read-Users
        foreach ($u in $users) {
            if (([string](Get-FieldValue $u "email" "")).ToLowerInvariant() -eq $email) {
                Send-Json -Response $Res -StatusCode 409 -Payload @{ error = "An account with this email already exists. Please sign in." }
                return
            }
        }

        $hashed = New-PasswordHash -Password $password
        $newUser = @{
            id         = New-UniqueId "usr"
            name       = $name
            phone      = $phone
            email      = $email
            salt       = $hashed.salt
            hash       = $hashed.hash
            iterations = $hashed.iterations
            createdAt  = (Get-Date).ToUniversalTime().ToString("o")
        }
        $users.Add($newUser)
        Write-Users -Users $users

        $token = New-RandomToken -ByteCount 32
        $now = (Get-Date).ToUniversalTime()
        $script:UserSessions[$token] = @{
            userId    = $newUser.id
            email     = $email
            createdAt = $now
            expiresAt = $now.AddHours($script:SessionDurationHours * 7)
        }
        $cookieVal = "$($script:UserCookieName)=$token; Path=/; HttpOnly; SameSite=Strict; Max-Age=$($script:SessionDurationHours * 7 * 3600)"
        Send-Json -Response $Res -StatusCode 201 -Headers @{ "Set-Cookie" = $cookieVal } -Payload @{
            ok    = $true
            token = $token
            user  = (To-PublicUser $newUser)
        }
        return
    }

    if ($Method -eq "POST" -and $Path -eq "/api/user/login") {
        if (-not (Test-SameOrigin -Request $Req)) {
            Send-Json -Response $Res -StatusCode 403 -Payload @{ error = "Invalid request origin." }
            return
        }
        $body = Read-RequestJson -Request $Req
        $email    = (Get-StringVal $body "email" "" 160).ToLowerInvariant()
        $password = [string](Get-FieldValue $body "password" "")

        $users = Read-Users
        $matched = $null
        foreach ($u in $users) {
            if (([string](Get-FieldValue $u "email" "")).ToLowerInvariant() -eq $email) {
                $matched = $u
                break
            }
        }
        if ($null -eq $matched -or -not (Test-Password -Password $password -AuthRecord $matched)) {
            Send-Json -Response $Res -StatusCode 401 -Payload @{ error = "Invalid email address or password." }
            return
        }

        $token = New-RandomToken -ByteCount 32
        $now = (Get-Date).ToUniversalTime()
        $script:UserSessions[$token] = @{
            userId    = [string](Get-FieldValue $matched "id" "")
            email     = $email
            createdAt = $now
            expiresAt = $now.AddHours($script:SessionDurationHours * 7)
        }
        $cookieVal = "$($script:UserCookieName)=$token; Path=/; HttpOnly; SameSite=Strict; Max-Age=$($script:SessionDurationHours * 7 * 3600)"
        Send-Json -Response $Res -StatusCode 200 -Headers @{ "Set-Cookie" = $cookieVal } -Payload @{
            ok    = $true
            token = $token
            user  = (To-PublicUser $matched)
        }
        return
    }

    if ($Method -eq "POST" -and $Path -eq "/api/user/logout") {
        $active = Get-ActiveUserSession -Request $Req
        if ($null -ne $active) {
            $script:UserSessions.Remove($active.token)
        }
        $clearCookie = "$($script:UserCookieName)=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0"
        Send-Json -Response $Res -StatusCode 200 -Headers @{ "Set-Cookie" = $clearCookie } -Payload @{ ok = $true }
        return
    }

    if ($Method -eq "PUT" -and $Path -eq "/api/user/profile") {
        if (-not (Test-SameOrigin -Request $Req)) {
            Send-Json -Response $Res -StatusCode 403 -Payload @{ error = "Invalid request origin." }
            return
        }
        $active = Get-ActiveUserSession -Request $Req
        if ($null -eq $active) {
            Send-Json -Response $Res -StatusCode 401 -Payload @{ error = "Please sign in first." }
            return
        }
        $body = Read-RequestJson -Request $Req
        $name  = Get-StringVal $body "name" "" 120
        $phone = Get-StringVal $body "phone" "" 32
        if ($name.Length -lt 2) {
            Send-Json -Response $Res -StatusCode 400 -Payload @{ error = "Please enter your full name." }
            return
        }
        if (($phone -replace '\D', '').Length -lt 7) {
            Send-Json -Response $Res -StatusCode 400 -Payload @{ error = "Please enter a valid mobile number." }
            return
        }
        $users = Read-Users
        $updated = $null
        for ($i = 0; $i -lt $users.Count; $i++) {
            if ([string](Get-FieldValue $users[$i] "id" "") -eq $active.session.userId) {
                $users[$i]["name"] = $name
                $users[$i]["phone"] = $phone
                $updated = $users[$i]
                break
            }
        }
        if ($null -eq $updated) {
            Send-Json -Response $Res -StatusCode 404 -Payload @{ error = "Account not found." }
            return
        }
        Write-Users -Users $users
        Send-Json -Response $Res -StatusCode 200 -Payload @{ ok = $true; user = (To-PublicUser $updated) }
        return
    }

    if ($Method -eq "GET" -and $Path -eq "/api/user/appointments") {
        $active = Get-ActiveUserSession -Request $Req
        if ($null -eq $active) {
            Send-Json -Response $Res -StatusCode 401 -Payload @{ error = "Please sign in first." }
            return
        }
        $users = Read-Users
        $me = $null
        foreach ($u in $users) {
            if ([string](Get-FieldValue $u "id" "") -eq $active.session.userId) { $me = $u; break }
        }
        if ($null -eq $me) {
            Send-Json -Response $Res -StatusCode 404 -Payload @{ error = "Account not found." }
            return
        }
        $myId = [string](Get-FieldValue $me "id" "")
        $myEmail = ([string](Get-FieldValue $me "email" "")).ToLowerInvariant()
        $myPhoneDigits = ([string](Get-FieldValue $me "phone" "")) -replace '\D', ''

        $db = Read-Db
        $mine = New-Object 'System.Collections.Generic.List[object]'
        foreach ($rawA in $db["appointments"]) {
            $a = ConvertTo-PlainObj $rawA
            $aUid = [string](Get-FieldValue $a "userId" "")
            $aEmail = ([string](Get-FieldValue $a "email" "")).ToLowerInvariant()
            $aPhoneDigits = ([string](Get-FieldValue $a "phone" "")) -replace '\D', ''
            $isMatch = ($aUid -ne "" -and $aUid -eq $myId) -or ($aEmail -ne "" -and $aEmail -eq $myEmail) -or ($myPhoneDigits.Length -ge 7 -and $aPhoneDigits -eq $myPhoneDigits)
            if ($isMatch) {
                $mine.Add($a)
            }
        }
        $mine.Sort([System.Comparison[object]]{
            param($x, $y)
            return [string]::Compare([string](Get-FieldValue $y "createdAt" ""), [string](Get-FieldValue $x "createdAt" ""), [System.StringComparison]::Ordinal)
        })
        Send-Json -Response $Res -StatusCode 200 -Payload @{ ok = $true; appointments = $mine }
        return
    }

    # --- Admin Auth ---
    if ($Method -eq "POST" -and $Path -eq "/api/admin/login") {
        if (-not (Test-SameOrigin -Request $Req)) {
            Send-Json -Response $Res -StatusCode 403 -Payload @{ error = "Invalid request origin." }
            return
        }
        $ip = if ($null -ne $Req.RemoteEndPoint) { $Req.RemoteEndPoint.Address.ToString() } else { "local" }
        $now = (Get-Date).ToUniversalTime()
        if ($script:LoginAttempts.ContainsKey($ip)) {
            $rec = $script:LoginAttempts[$ip]
            if ($rec.count -ge 5 -and $now -lt $rec.lockedUntil) {
                $secs = [int][Math]::Ceiling(($rec.lockedUntil - $now).TotalSeconds)
                Send-Json -Response $Res -StatusCode 429 -Payload @{ error = "Too many failed attempts. Try again in $secs seconds." }
                return
            }
            if ($now -ge $rec.lockedUntil -and $rec.count -ge 5) {
                $script:LoginAttempts.Remove($ip)
            }
        }

        $body = Read-RequestJson -Request $Req
        $username = Get-StringVal $body "username" "" 64
        $password = [string](Get-FieldValue $body "password" "")
        $auth = Read-AdminAuth

        $expectedUser = [string](Get-FieldValue $auth "username" "admin")
        if ($username -eq $expectedUser -and (Test-Password -Password $password -AuthRecord $auth)) {
            if ($script:LoginAttempts.ContainsKey($ip)) {
                $script:LoginAttempts.Remove($ip)
            }
            $token = New-RandomToken -ByteCount 32
            $script:Sessions[$token] = @{
                username  = $expectedUser
                createdAt = $now
                expiresAt = $now.AddHours($script:SessionDurationHours)
            }
            $cookieVal = "$($script:SessionCookieName)=$token; Path=/; HttpOnly; SameSite=Strict; Max-Age=$($script:SessionDurationHours * 3600)"
            Send-Json -Response $Res -StatusCode 200 -Headers @{ "Set-Cookie" = $cookieVal } -Payload @{
                ok                   = $true
                username             = $expectedUser
                token                = $token
                usingDefaultPassword = [bool](Get-FieldValue $auth "usingDefaultPassword" $false)
            }
            return
        }

        if (-not $script:LoginAttempts.ContainsKey($ip)) {
            $script:LoginAttempts[$ip] = @{ count = 0; lockedUntil = $now }
        }
        $script:LoginAttempts[$ip].count++
        if ($script:LoginAttempts[$ip].count -ge 5) {
            $script:LoginAttempts[$ip].lockedUntil = $now.AddSeconds(60)
        }
        Send-Json -Response $Res -StatusCode 401 -Payload @{ error = "Invalid username or password." }
        return
    }

    if ($Method -eq "POST" -and $Path -eq "/api/admin/logout") {
        $active = Get-ActiveSession -Request $Req
        if ($null -ne $active) {
            $script:Sessions.Remove($active.token)
        }
        $clearCookie = "$($script:SessionCookieName)=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0"
        Send-Json -Response $Res -StatusCode 200 -Headers @{ "Set-Cookie" = $clearCookie } -Payload @{ ok = $true }
        return
    }

    # --- Protected Admin Routes ---
    if ($Path.StartsWith("/api/admin/")) {
        if ($Method -ne "GET" -and -not (Test-SameOrigin -Request $Req)) {
            Send-Json -Response $Res -StatusCode 403 -Payload @{ error = "Invalid request origin." }
            return
        }
        $active = Get-ActiveSession -Request $Req
        if ($null -eq $active) {
            Send-Json -Response $Res -StatusCode 401 -Payload @{ error = "Authentication required." }
            return
        }

        if ($Method -eq "GET" -and $Path -eq "/api/admin/me") {
            $auth = Read-AdminAuth
            Send-Json -Response $Res -StatusCode 200 -Payload @{
                authenticated        = $true
                username             = $active.session.username
                usingDefaultPassword = [bool](Get-FieldValue $auth "usingDefaultPassword" $false)
            }
            return
        }

        if ($Method -eq "POST" -and $Path -eq "/api/admin/change-password") {
            $body = Read-RequestJson -Request $Req
            $current = [string](Get-FieldValue $body "currentPassword" "")
            $newPass = [string](Get-FieldValue $body "newPassword" "")
            $auth = Read-AdminAuth
            if (-not (Test-Password -Password $current -AuthRecord $auth)) {
                Send-Json -Response $Res -StatusCode 400 -Payload @{ error = "Current password is incorrect." }
                return
            }
            if ($newPass.Length -lt 8) {
                Send-Json -Response $Res -StatusCode 400 -Payload @{ error = "New password must be at least 8 characters long." }
                return
            }
            $hashed = New-PasswordHash -Password $newPass
            $updated = @{
                username             = [string](Get-FieldValue $auth "username" "admin")
                salt                 = $hashed.salt
                hash                 = $hashed.hash
                iterations           = $hashed.iterations
                usingDefaultPassword = $false
                updatedAt            = (Get-Date).ToUniversalTime().ToString("o")
            }
            Write-Utf8NoBom -Path $AuthPath -Content ($script:JsonSerializer.Serialize($updated))
            Send-Json -Response $Res -StatusCode 200 -Payload @{ ok = $true; message = "Password updated successfully." }
            return
        }

        if ($Method -eq "GET" -and $Path -eq "/api/admin/dashboard") {
            $db = Read-Db
            $appts = ConvertTo-PlainList $db["appointments"]
            $appts.Sort([System.Comparison[object]]{
                param($x, $y)
                $ax = [string](Get-FieldValue $x "createdAt" "")
                $ay = [string](Get-FieldValue $y "createdAt" "")
                return [string]::Compare($ay, $ax, [System.StringComparison]::Ordinal)
            })
            $services = ConvertTo-PlainList $db["services"]
            $gallery = ConvertTo-PlainList $db["gallery"]
            $reviews = ConvertTo-PlainList $db["reviews"]
            $customers = Build-CustomerSummaries -Appointments $appts -Services $services

            $pending = 0
            $confirmed = 0
            $completed = 0
            $rejected = 0
            $estRevenue = 0.0
            foreach ($a in $appts) {
                $st = [string](Get-FieldValue $a "status" "pending")
                if ($st -eq "pending") { $pending++ }
                elseif ($st -eq "confirmed") { $confirmed++; $estRevenue += [double](Get-FieldValue $a "estimatedPrice" 0) }
                elseif ($st -eq "completed") { $completed++; $estRevenue += [double](Get-FieldValue $a "estimatedPrice" 0) }
                elseif ($st -eq "rejected") { $rejected++ }
            }

            Send-Json -Response $Res -StatusCode 200 -Payload @{
                stats = @{
                    totalAppointments = $appts.Count
                    pendingCount      = $pending
                    confirmedCount    = $confirmed
                    completedCount    = $completed
                    rejectedCount     = $rejected
                    totalCustomers    = $customers.Count
                    totalServices     = $services.Count
                    totalGallery      = $gallery.Count
                    totalReviews      = $reviews.Count
                    estimatedRevenue  = $estRevenue
                }
                appointments = $appts
                customers    = $customers
                services     = $services
                gallery      = $gallery
                reviews      = $reviews
                settings     = (ConvertTo-PlainObj $db["settings"])
            }
            return
        }

        if ($Path -match '^/api/admin/appointments/([A-Za-z0-9\-_]+)$') {
            $id = $matches[1]
            $db = Read-Db
            $list = New-Object System.Collections.ArrayList
            $found = $null
            foreach ($a in $db["appointments"]) {
                if ([string]$a["id"] -eq $id) {
                    $found = $a
                } else {
                    [void]$list.Add($a)
                }
            }
            if ($null -eq $found) {
                Send-Json -Response $Res -StatusCode 404 -Payload @{ error = "Appointment not found." }
                return
            }
            if ($Method -eq "DELETE") {
                $db["appointments"] = @($list)
                Write-Db -Db $db
                Send-Json -Response $Res -StatusCode 200 -Payload @{ ok = $true }
                return
            }
            if ($Method -eq "PATCH" -or $Method -eq "PUT") {
                $body = Read-RequestJson -Request $Req
                $allowedStatuses = @("pending", "confirmed", "rejected", "completed")
                if ($body.ContainsKey("status")) {
                    $st = ([string]$body["status"]).ToLowerInvariant()
                    if ($allowedStatuses -contains $st) {
                        $found["status"] = $st
                    } else {
                        Send-Json -Response $Res -StatusCode 400 -Payload @{ error = "Invalid appointment status." }
                        return
                    }
                }
                if ($body.ContainsKey("adminNotes")) {
                    $found["adminNotes"] = Get-StringVal $body "adminNotes" "" 500
                }
                $found["updatedAt"] = (Get-Date).ToUniversalTime().ToString("o")
                [void]$list.Add($found)
                $db["appointments"] = @($list)
                Write-Db -Db $db
                Send-Json -Response $Res -StatusCode 200 -Payload @{ ok = $true; appointment = $found }
                return
            }
        }

        if ($Method -eq "POST" -and $Path -eq "/api/admin/services") {
            $body = Read-RequestJson -Request $Req
            $name = Get-StringVal $body "name" "" 120
            if ($name.Length -lt 2) {
                Send-Json -Response $Res -StatusCode 400 -Payload @{ error = "Service name is required." }
                return
            }
            $image = Get-StringVal $body "image" "/images/service-haircut.png" 500
            if (-not (Test-SafeImageUrl $image)) {
                $image = "/images/service-haircut.png"
            }
            $price = [Math]::Max(0, [double](Get-FieldValue $body "price" 0))
            $svc = @{
                id          = New-UniqueId "svc"
                name        = $name
                category    = Get-StringVal $body "category" "Hair" 60
                price       = $price
                pricePrefix = Get-StringVal $body "pricePrefix" "From " 20
                duration    = Get-StringVal $body "duration" "60 mins" 40
                description = Get-StringVal $body "description" "" 500
                image       = $image
                featured    = [bool](Get-FieldValue $body "featured" $false)
                active      = [bool](Get-FieldValue $body "active" $true)
            }
            $db = Read-Db
            $list = New-Object System.Collections.ArrayList
            foreach ($s in $db["services"]) { [void]$list.Add($s) }
            [void]$list.Add($svc)
            $db["services"] = @($list)
            Write-Db -Db $db
            Send-Json -Response $Res -StatusCode 201 -Payload @{ ok = $true; service = $svc }
            return
        }

        if ($Path -match '^/api/admin/services/([A-Za-z0-9\-_]+)$') {
            $id = $matches[1]
            $db = Read-Db
            $list = New-Object System.Collections.ArrayList
            $foundIdx = -1
            $idx = 0
            foreach ($s in $db["services"]) {
                if ([string]$s["id"] -eq $id) { $foundIdx = $idx }
                [void]$list.Add($s)
                $idx++
            }
            if ($foundIdx -lt 0) {
                Send-Json -Response $Res -StatusCode 404 -Payload @{ error = "Service not found." }
                return
            }
            if ($Method -eq "DELETE") {
                $list.RemoveAt($foundIdx)
                $db["services"] = @($list)
                Write-Db -Db $db
                Send-Json -Response $Res -StatusCode 200 -Payload @{ ok = $true }
                return
            }
            if ($Method -eq "PUT" -or $Method -eq "PATCH") {
                $body = Read-RequestJson -Request $Req
                $svc = $list[$foundIdx]
                if ($body.ContainsKey("name")) {
                    $nm = Get-StringVal $body "name" "" 120
                    if ($nm.Length -ge 2) { $svc["name"] = $nm }
                }
                if ($body.ContainsKey("category"))    { $svc["category"]    = Get-StringVal $body "category" "Hair" 60 }
                if ($body.ContainsKey("price"))       { $svc["price"]       = [Math]::Max(0, [double]$body["price"]) }
                if ($body.ContainsKey("pricePrefix")) { $svc["pricePrefix"] = Get-StringVal $body "pricePrefix" "" 20 }
                if ($body.ContainsKey("duration"))    { $svc["duration"]    = Get-StringVal $body "duration" "60 mins" 40 }
                if ($body.ContainsKey("description")) { $svc["description"] = Get-StringVal $body "description" "" 500 }
                if ($body.ContainsKey("featured"))    { $svc["featured"]    = [bool]$body["featured"] }
                if ($body.ContainsKey("active"))      { $svc["active"]      = [bool]$body["active"] }
                if ($body.ContainsKey("image")) {
                    $img = Get-StringVal $body "image" "" 500
                    if (Test-SafeImageUrl $img) { $svc["image"] = $img }
                }
                $list[$foundIdx] = $svc
                $db["services"] = @($list)
                Write-Db -Db $db
                Send-Json -Response $Res -StatusCode 200 -Payload @{ ok = $true; service = $svc }
                return
            }
        }

        if ($Method -eq "POST" -and $Path -eq "/api/admin/upload") {
            $body = Read-RequestJson -Request $Req
            $dataUrl = [string](Get-FieldValue $body "dataUrl" "")
            if ($dataUrl -notmatch '^data:image/(png|jpeg|jpg|webp);base64,(.+)$') {
                Send-Json -Response $Res -StatusCode 400 -Payload @{ error = "Only PNG, JPG, or WEBP images are allowed." }
                return
            }
            $fmt = $matches[1].ToLowerInvariant()
            $b64 = $matches[2]
            $bytes = [Convert]::FromBase64String($b64)
            if ($bytes.Length -eq 0 -or $bytes.Length -gt $script:MaxUploadBytes) {
                Send-Json -Response $Res -StatusCode 400 -Payload @{ error = "Image must be between 1 byte and 5 MB." }
                return
            }
            $isPng  = ($bytes.Length -gt 8 -and $bytes[0] -eq 0x89 -and $bytes[1] -eq 0x50 -and $bytes[2] -eq 0x4E -and $bytes[3] -eq 0x47)
            $isJpg  = ($bytes.Length -gt 3 -and $bytes[0] -eq 0xFF -and $bytes[1] -eq 0xD8 -and $bytes[2] -eq 0xFF)
            $isWebp = ($bytes.Length -gt 12 -and $bytes[0] -eq 0x52 -and $bytes[1] -eq 0x49 -and $bytes[2] -eq 0x46 -and $bytes[3] -eq 0x46 -and $bytes[8] -eq 0x57 -and $bytes[9] -eq 0x45 -and $bytes[10] -eq 0x42 -and $bytes[11] -eq 0x50)
            if (-not ($isPng -or $isJpg -or $isWebp)) {
                Send-Json -Response $Res -StatusCode 400 -Payload @{ error = "Invalid image file signature." }
                return
            }
            $ext = if ($isPng) { ".png" } elseif ($isWebp) { ".webp" } else { ".jpg" }
            $fileName = "upload-" + ([Guid]::NewGuid().ToString("N").Substring(0, 12)) + $ext
            $dest = Join-Path $UploadsDir $fileName
            [System.IO.File]::WriteAllBytes($dest, $bytes)
            Send-Json -Response $Res -StatusCode 201 -Payload @{ ok = $true; url = "/uploads/$fileName" }
            return
        }

        if ($Method -eq "POST" -and $Path -eq "/api/admin/gallery") {
            $body = Read-RequestJson -Request $Req
            $image = Get-StringVal $body "image" "" 500
            $title = Get-StringVal $body "title" "" 120
            if (-not (Test-SafeImageUrl $image)) {
                Send-Json -Response $Res -StatusCode 400 -Payload @{ error = "Please provide a valid image URL or upload an image." }
                return
            }
            if ($title.Length -lt 2) {
                Send-Json -Response $Res -StatusCode 400 -Payload @{ error = "Image title is required." }
                return
            }
            $item = @{
                id        = New-UniqueId "gal"
                title     = $title
                category  = Get-StringVal $body "category" "Salon Interior" 60
                caption   = Get-StringVal $body "caption" "" 240
                image     = $image
                createdAt = (Get-Date).ToUniversalTime().ToString("o")
            }
            $db = Read-Db
            $list = New-Object System.Collections.ArrayList
            foreach ($g in $db["gallery"]) { [void]$list.Add($g) }
            $list.Insert(0, $item)
            $db["gallery"] = @($list)
            Write-Db -Db $db
            Send-Json -Response $Res -StatusCode 201 -Payload @{ ok = $true; item = $item }
            return
        }

        if ($Method -eq "DELETE" -and $Path -match '^/api/admin/gallery/([A-Za-z0-9\-_]+)$') {
            $id = $matches[1]
            $db = Read-Db
            $list = New-Object System.Collections.ArrayList
            $removed = $null
            foreach ($g in $db["gallery"]) {
                if ([string]$g["id"] -eq $id) {
                    $removed = $g
                } else {
                    [void]$list.Add($g)
                }
            }
            if ($null -eq $removed) {
                Send-Json -Response $Res -StatusCode 404 -Payload @{ error = "Gallery item not found." }
                return
            }
            $db["gallery"] = @($list)
            Write-Db -Db $db
            $imgUrl = [string](Get-FieldValue $removed "image" "")
            if ($imgUrl.StartsWith("/uploads/")) {
                $safeName = [System.IO.Path]::GetFileName($imgUrl)
                $fileToDel = Join-Path $UploadsDir $safeName
                if (Test-Path $fileToDel -PathType Leaf) {
                    Remove-Item $fileToDel -Force -ErrorAction SilentlyContinue
                }
            }
            Send-Json -Response $Res -StatusCode 200 -Payload @{ ok = $true }
            return
        }

        if ($Method -eq "POST" -and $Path -eq "/api/admin/reviews") {
            $body = Read-RequestJson -Request $Req
            $name = Get-StringVal $body "name" "" 100
            $comment = Get-StringVal $body "comment" "" 600
            if ($name.Length -lt 2 -or $comment.Length -lt 5) {
                Send-Json -Response $Res -StatusCode 400 -Payload @{ error = "Name and feedback are required." }
                return
            }
            $rev = @{
                id      = New-UniqueId "rev"
                name    = $name
                service = Get-StringVal $body "service" "Salon Experience" 100
                rating  = [Math]::Max(1, [Math]::Min(5, [int](Get-FieldValue $body "rating" 5)))
                comment = $comment
                date    = Get-StringVal $body "date" (Get-Date).ToString("yyyy-MM-dd") 20
                visible = [bool](Get-FieldValue $body "visible" $true)
            }
            $db = Read-Db
            $list = New-Object System.Collections.ArrayList
            foreach ($r in $db["reviews"]) { [void]$list.Add($r) }
            $list.Insert(0, $rev)
            $db["reviews"] = @($list)
            Write-Db -Db $db
            Send-Json -Response $Res -StatusCode 201 -Payload @{ ok = $true; review = $rev }
            return
        }

        if ($Path -match '^/api/admin/reviews/([A-Za-z0-9\-_]+)$') {
            $id = $matches[1]
            $db = Read-Db
            $list = New-Object System.Collections.ArrayList
            $foundIdx = -1
            $idx = 0
            foreach ($r in $db["reviews"]) {
                if ([string]$r["id"] -eq $id) { $foundIdx = $idx }
                [void]$list.Add($r)
                $idx++
            }
            if ($foundIdx -lt 0) {
                Send-Json -Response $Res -StatusCode 404 -Payload @{ error = "Review not found." }
                return
            }
            if ($Method -eq "DELETE") {
                $list.RemoveAt($foundIdx)
                $db["reviews"] = @($list)
                Write-Db -Db $db
                Send-Json -Response $Res -StatusCode 200 -Payload @{ ok = $true }
                return
            }
            if ($Method -eq "PUT" -or $Method -eq "PATCH") {
                $body = Read-RequestJson -Request $Req
                $rev = $list[$foundIdx]
                if ($body.ContainsKey("visible")) { $rev["visible"] = [bool]$body["visible"] }
                if ($body.ContainsKey("rating"))  { $rev["rating"]  = [Math]::Max(1, [Math]::Min(5, [int]$body["rating"])) }
                if ($body.ContainsKey("comment")) { $rev["comment"] = Get-StringVal $body "comment" "" 600 }
                if ($body.ContainsKey("name"))    { $rev["name"]    = Get-StringVal $body "name" "" 100 }
                if ($body.ContainsKey("service")) { $rev["service"] = Get-StringVal $body "service" "" 100 }
                $list[$foundIdx] = $rev
                $db["reviews"] = @($list)
                Write-Db -Db $db
                Send-Json -Response $Res -StatusCode 200 -Payload @{ ok = $true; review = $rev }
                return
            }
        }

        if ($Method -eq "PUT" -and $Path -eq "/api/admin/settings") {
            $body = Read-RequestJson -Request $Req
            $db = Read-Db
            $settings = $db["settings"]
            $allowedKeys = @(
                "brandName", "tagline", "address", "phone", "whatsapp",
                "email", "instagram", "instagramHandle", "facebook",
                "hoursWeekday", "hoursWeekend", "mapEmbedUrl", "mapLink",
                "currency", "bookingNote", "heroHeading", "heroSubtext"
            )
            foreach ($key in $allowedKeys) {
                if ($body.ContainsKey($key)) {
                    $val = Get-StringVal $body $key "" 1000
                    if ($key -eq "mapEmbedUrl" -or $key -eq "mapLink" -or $key -eq "instagram" -or $key -eq "facebook") {
                        if ($val -ne "" -and -not ($val.StartsWith("https://") -or $val.StartsWith("http://"))) {
                            continue
                        }
                    }
                    $settings[$key] = $val
                }
            }
            $db["settings"] = $settings
            Write-Db -Db $db
            Send-Json -Response $Res -StatusCode 200 -Payload @{ ok = $true; settings = $settings }
            return
        }
    }

    Send-Json -Response $Res -StatusCode 404 -Payload @{ error = "API endpoint not found: $Method $Path" }
}

# --- Startup ---
Initialize-AdminAuth

$prefix = "http://127.0.0.1:$Port/"
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add($prefix)
$listener.Start()

Write-Host ""
Write-Host "  ====================================================" -ForegroundColor DarkYellow
Write-Host "    365 DAYS SALON  |  Luxury Salon Server Running" -ForegroundColor White
Write-Host "  ====================================================" -ForegroundColor DarkYellow
Write-Host "    Website : $prefix" -ForegroundColor Green
Write-Host "    Admin   : ${prefix}admin" -ForegroundColor Cyan
Write-Host "    Press Ctrl+C to stop the server." -ForegroundColor Gray
Write-Host ""

if ($OpenBrowser) {
    Start-Process $prefix
}

try {
    while ($listener.IsListening) {
        $context = $listener.GetContext()
        try {
            $req = $context.Request
            $res = $context.Response
            $method = $req.HttpMethod.ToUpperInvariant()
            $rawPath = $req.Url.AbsolutePath

            if ($rawPath.StartsWith("/api/")) {
                Handle-ApiRequest -Context $context -Method $method -Path $rawPath
            } elseif ($rawPath -eq "/admin" -or $rawPath -eq "/admin/" -or $rawPath -eq "/admin.html") {
                $res.StatusCode = 302
                $res.Headers.Add("Location", "/#admin")
                $res.OutputStream.Close()
            } elseif ($method -eq "GET" -or $method -eq "HEAD") {
                Serve-StaticFile -Response $res -RequestPath $rawPath -HeadOnly ($method -eq "HEAD")
            } else {
                Send-Json -Response $res -StatusCode 405 -Payload @{ error = "Method not allowed" }
            }
        } catch {
            $errMsg = $_.Exception.Message
            Write-Host "[Error] $errMsg" -ForegroundColor Red
            try {
                if ($errMsg -eq "PAYLOAD_TOO_LARGE") {
                    Send-Json -Response $context.Response -StatusCode 413 -Payload @{ error = "Request payload is too large." }
                } else {
                    Send-Json -Response $context.Response -StatusCode 500 -Payload @{ error = "Internal server error." }
                }
            } catch {}
        }
    }
} finally {
    $listener.Stop()
    $listener.Close()
}
