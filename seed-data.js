// Public preview seed data (used only when opened directly via file:// without server.ps1)
// Contains NO admin credentials or private customer data.
window.SALON_SEED_DATA = {
  settings: {
    brandName: "365 Days Salon",
    tagline: "Your Beauty, Our Everyday Passion.",
    heroHeading: "Look Beautiful. Feel Confident. Every Day.",
    heroSubtext: "Step into a sanctuary of modern elegance where master stylists, bespoke skincare, and luminous artistry come together to celebrate your radiance — every single day of the year.",
    address: "Suite 204, Rose Gold Plaza, MG Road, Bandra West, Mumbai 400050",
    phone: "+91 98201 36500",
    whatsapp: "919820136500",
    email: "hello@365dayssalon.com",
    instagram: "https://instagram.com/365dayssalon",
    instagramHandle: "@365dayssalon",
    facebook: "https://facebook.com/365dayssalon",
    hoursWeekday: "Mon – Sat: 10:00 AM – 8:30 PM",
    hoursWeekend: "Sunday: 11:00 AM – 7:00 PM",
    mapEmbedUrl: "https://www.google.com/maps?q=Bandra+West+Mumbai&output=embed",
    mapLink: "https://maps.google.com/?q=Bandra+West+Mumbai",
    currency: "₹",
    bookingNote: "Complimentary consultation included with every appointment. Cancel or reschedule up to 4 hours prior."
  },
  services: [
    {
      id: "svc-haircut",
      name: "Haircut & Styling",
      category: "Hair",
      price: 800,
      pricePrefix: "From ",
      duration: "45–60 mins",
      description: "Precision tailored cuts, layered silhouettes, and signature luxury blowouts designed to flatter your face shape and texture.",
      image: "/images/service-haircut.jpg",
      featured: true,
      active: true
    },
    {
      id: "svc-hair-spa",
      name: "Hair Spa",
      category: "Hair",
      price: 1500,
      pricePrefix: "From ",
      duration: "60 mins",
      description: "Deeply restorative scalp therapy with warm aromatic steam, botanical masks, and tension-melting massage for luminous strength.",
      image: "/images/service-hair-spa.jpg",
      featured: true,
      active: true
    },
    {
      id: "svc-hair-color",
      name: "Hair Coloring",
      category: "Hair",
      price: 3500,
      pricePrefix: "From ",
      duration: "120–180 mins",
      description: "Dimensional balayage, global gloss color, subtle rose-gold highlights, and ammonia-free formulations for rich, lasting shine.",
      image: "/images/service-hair-color.jpg",
      featured: true,
      active: true
    },
    {
      id: "svc-hair-straight",
      name: "Hair Straightening",
      category: "Hair",
      price: 5500,
      pricePrefix: "From ",
      duration: "180 mins",
      description: "Sleek, long-lasting straightening crafted with bond-protecting serums to keep every strand silky, smooth, and resilient.",
      image: "/images/service-haircut.jpg",
      featured: false,
      active: true
    },
    {
      id: "svc-hair-smooth",
      name: "Hair Smoothening",
      category: "Hair",
      price: 4800,
      pricePrefix: "From ",
      duration: "150–180 mins",
      description: "Frizz-eliminating keratin and nano-plastia smoothening that delivers effortless mirror shine and natural flowing movement.",
      image: "/images/service-hair-smooth.jpg",
      featured: false,
      active: true
    },
    {
      id: "svc-facial",
      name: "Facial & Cleanup",
      category: "Skin",
      price: 1800,
      pricePrefix: "From ",
      duration: "60–75 mins",
      description: "Purifying glass-skin cleanups and decadent brightening facials using clinical botanicals for calm, radiant, supple skin.",
      image: "/images/service-facial.jpg",
      featured: true,
      active: true
    },
    {
      id: "svc-bridal",
      name: "Bridal Makeup",
      category: "Makeup",
      price: 18000,
      pricePrefix: "From ",
      duration: "180 mins",
      description: "Bespoke HD & airbrush bridal artistry with draping, lash customization, and luminous skin prep tailored for timeless photography.",
      image: "/images/service-bridal-makeup.jpg",
      featured: true,
      active: true
    },
    {
      id: "svc-party",
      name: "Party Makeup",
      category: "Makeup",
      price: 4500,
      pricePrefix: "From ",
      duration: "75–90 mins",
      description: "Soft glam, sculpted evening radiance, and festive makeup looks curated to complement your outfit and last all night.",
      image: "/images/service-party-makeup.jpg",
      featured: true,
      active: true
    },
    {
      id: "svc-mani-pedi",
      name: "Manicure & Pedicure",
      category: "Nails & Care",
      price: 1400,
      pricePrefix: "From ",
      duration: "75 mins",
      description: "Spa-grade soak, gentle exfoliation, cuticle care, soothing massage, and long-wear gel or glossy nude polish finishes.",
      image: "/images/service-manicure.jpg",
      featured: false,
      active: true
    },
    {
      id: "svc-waxing",
      name: "Waxing & Threading",
      category: "Nails & Care",
      price: 750,
      pricePrefix: "From ",
      duration: "30–45 mins",
      description: "Gentle cartridge & peel-off luxury waxing paired with precision brow mapping and threading in ultra-hygienic private suites.",
      image: "/images/service-threading.jpg",
      featured: false,
      active: true
    },
    {
      id: "svc-skincare",
      name: "Skin Care Treatments",
      category: "Skin",
      price: 2800,
      pricePrefix: "From ",
      duration: "75–90 mins",
      description: "Targeted hydration infusions, hydra-glow therapy, detan rituals, and age-renewing treatments customized by skin specialists.",
      image: "/images/service-skincare.jpg",
      featured: false,
      active: true
    },
    {
      id: "svc-grooming",
      name: "Grooming Services",
      category: "Grooming",
      price: 1200,
      pricePrefix: "From ",
      duration: "45–60 mins",
      description: "Sharp tailored men's haircuts, hot-towel beard sculpting, charcoal detox facials, and effortless modern grooming essentials.",
      image: "/images/service-grooming.jpg",
      featured: false,
      active: true
    }
  ],
  gallery: [
    {
      id: "gal-1",
      title: "The Signature Styling Lounge",
      category: "Salon Interior",
      caption: "Travertine marble, velvet chairs, and warm rose-gold illumination.",
      image: "/images/hero-salon.jpg"
    },
    {
      id: "gal-2",
      title: "Radiance Bridal Look",
      category: "Makeup Looks",
      caption: "Soft rose-gold dewy bridal artistry crafted for luminous photography.",
      image: "/images/service-bridal-makeup.jpg"
    },
    {
      id: "gal-3",
      title: "Caramel Honey Balayage",
      category: "Hair Transformations",
      caption: "Hand-painted dimension with silky gloss finish and soft waves.",
      image: "/images/service-hair-color.jpg"
    },
    {
      id: "gal-4",
      title: "Serene Consultation Suite",
      category: "Salon Interior",
      caption: "Our calm beige & boucle lounge designed for unhurried pampering.",
      image: "/images/about-interior.jpg"
    },
    {
      id: "gal-5",
      title: "Hollywood Blowout Waves",
      category: "Hair Styling",
      caption: "Bouncy volume and mirror shine finished with botanical oils.",
      image: "/images/service-haircut.jpg"
    },
    {
      id: "gal-6",
      title: "Evening Soft Glam",
      category: "Makeup Looks",
      caption: "Bronze-rose lids and velvet satin lips for cocktail celebrations.",
      image: "/images/service-party-makeup.jpg"
    },
    {
      id: "gal-7",
      title: "Hydra-Glow Skin Ritual",
      category: "Beauty Treatments",
      caption: "Relaxing botanical infusion leaving skin visibly plumper and calm.",
      image: "/images/service-facial.jpg"
    },
    {
      id: "gal-8",
      title: "Glass Hair Smoothening",
      category: "Hair Transformations",
      caption: "Sleek, humidity-proof silkiness that flows with zero frizz.",
      image: "/images/service-hair-smooth.jpg"
    },
    {
      id: "gal-9",
      title: "Luxury Nude Manicure",
      category: "Beauty Treatments",
      caption: "Refined cuticle therapy and glossy rose-neutral gel nails.",
      image: "/images/service-manicure.jpg"
    }
  ],
  reviews: [
    {
      id: "rev-1",
      name: "Ananya Deshmukh",
      service: "Bridal Makeup",
      rating: 5,
      comment: "My bridal makeup was beyond dreamy! Luminous skin that lasted 14 hours through tears, lights, and dancing. The team felt like family and the studio is breathtaking.",
      date: "2026-12-18"
    },
    {
      id: "rev-2",
      name: "Meera Nair",
      service: "Hair Coloring",
      rating: 5,
      comment: "I walked in wanting subtle caramel balayage and left feeling like a brand new person. Zero damage, incredible shine, and such warm, attentive stylists.",
      date: "2026-12-14"
    },
    {
      id: "rev-3",
      name: "Riya Kapoor",
      service: "Facial & Cleanup",
      rating: 5,
      comment: "The cleanest, most serene salon I have ever visited. My skin actually glowed for days after the hydration facial. 365 Days Salon is officially my monthly ritual.",
      date: "2026-12-10"
    },
    {
      id: "rev-4",
      name: "Kabir Malhotra",
      service: "Grooming Services",
      rating: 5,
      comment: "Finally a luxury salon where men's grooming gets real craftsmanship. Sharp fade, relaxing hot-towel beard sculpt, great espresso, and spotless hygiene.",
      date: "2026-12-06"
    },
    {
      id: "rev-5",
      name: "Simran Kaur",
      service: "Hair Smoothening",
      rating: 5,
      comment: "Six weeks later and my hair is still silky, glossy, and completely frizz-free even in Mumbai humidity. Worth every single rupee!",
      date: "2026-12-02"
    },
    {
      id: "rev-6",
      name: "Priya Sharma",
      service: "Manicure & Pedicure",
      rating: 5,
      comment: "The ambiance alone melts your stress away — rose gold touches, soothing music, and the best gel manicure I've had in years.",
      date: "2026-11-28"
    }
  ]
};
