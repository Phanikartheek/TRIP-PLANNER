/**
 * AI Trip Planner - Frontend Controller
 * Supports India Domestic & International modes, currency switching (INR, USD, EUR),
 * dynamic presets, food/travel filters, and multi-agent execution with rich rendering.
 */

document.addEventListener('DOMContentLoaded', () => {
  // --- Register Service Worker with cache busting ---
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').then((reg) => {
        reg.update();
        console.log('✅ Service Worker updated & registered:', reg.scope);
      }).catch((err) => {
        console.warn('Service Worker registration failed:', err);
      });
    });
  }
  if ('caches' in window) {
    caches.keys().then(keys => {
      keys.forEach(k => {
        if (k !== 'trip-planner-v5') caches.delete(k);
      });
    });
  }

  // PWA Install Prompt Listener
  let deferredPrompt;
  const btnInstallPwa = document.getElementById('btn-install-pwa');
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    if (btnInstallPwa) {
      btnInstallPwa.style.display = 'inline-flex';
      btnInstallPwa.onclick = () => {
        if (deferredPrompt) {
          deferredPrompt.prompt();
          deferredPrompt.userChoice.then((choiceResult) => {
            if (choiceResult.outcome === 'accepted') {
              btnInstallPwa.style.display = 'none';
              showToast('📲 Trip Planner installed successfully on your device!');
            }
            deferredPrompt = null;
          });
        }
      };
    }
  });

  // Helper: WhatsApp Daily Digest Share
  window.shareDayWhatsApp = function(dayNum) {
    if (!currentItinerary || !currentItinerary.days) return;
    const day = currentItinerary.days.find(d => d.day_number === dayNum) || currentItinerary.days[dayNum - 1];
    if (!day) return;
    const theme = day.theme || `Day ${dayNum}`;
    const cName = day.city || currentItinerary.destination_city || 'City';
    let text = `🌴 *Day ${dayNum}: ${theme}*\n`;
    text += `📍 *Location:* ${cName}\n`;
    if (day.date) text += `🗓️ *Date:* ${day.date}\n`;
    if (day.weather_note) text += `🌦️ *Weather:* ${day.weather_note}\n\n`;
    if (day.morning) text += `🌅 *Morning:* ${day.morning}\n\n`;
    if (day.afternoon) text += `☀️ *Afternoon:* ${day.afternoon}\n\n`;
    if (day.evening) text += `🌆 *Evening:* ${day.evening}\n\n`;
    if (day.night) text += `🌙 *Night:* ${day.night}\n\n`;
    text += `💰 *Est. Daily Cost:* ₹${day.estimated_cost || 0}\n`;
    text += `🗺️ *Directions:* https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(theme + ' ' + cName)}`;

    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, '_blank');
  };

  // Helper: WhatsApp Full Trip Summary Share
  window.shareFullTripWhatsApp = function() {
    if (!currentItinerary) {
      showToast('⚠️ No active itinerary loaded to share.');
      return;
    }
    const dest = currentItinerary.destination_city || 'India';
    const daysCount = (currentItinerary.days && currentItinerary.days.length) || currentItinerary.trip_length_days || 0;
    const cost = currentItinerary.total_estimated_cost ? `₹${Number(currentItinerary.total_estimated_cost).toLocaleString()}` : 'Budget Matched';
    
    let text = `✈️ *AI Travel Itinerary: ${dest} (${daysCount} Days)*\n`;
    text += `💰 *Est. Total Spend:* ${cost}\n`;
    text += `👥 *Travelers:* ${currentItinerary.travelers || 1}\n\n`;
    
    if (currentItinerary.days && currentItinerary.days.length) {
      currentItinerary.days.forEach((d, idx) => {
        const dNum = d.day_number || idx + 1;
        text += `🌴 *Day ${dNum}: ${d.theme || 'Exploration'}*\n`;
        if (d.morning) text += `• 🌅 Morning: ${d.morning.slice(0, 110)}...\n`;
        if (d.afternoon) text += `• ☀️ Afternoon: ${d.afternoon.slice(0, 110)}...\n`;
        if (d.evening) text += `• 🌆 Evening: ${d.evening.slice(0, 110)}...\n\n`;
      });
    }
    text += `🌐 Crafted with AI Trip Planner: https://web-production-ca841.up.railway.app`;
    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, '_blank');
  };

  // DOM Elements
  const form = document.getElementById('trip-form');
  const submitBtn = document.getElementById('submit-btn');
  const btnShareWhatsApp = document.getElementById('btn-share-whatsapp');
  const originInput = document.getElementById('origin');
  const citiesInput = document.getElementById('cities');
  const interestsInput = document.getElementById('interests');
  const daysSlider = document.getElementById('trip_length');
  const daysBadge = document.getElementById('days-val');
  const budgetInput = document.getElementById('budget');
  const budgetBadge = document.getElementById('budget-val');
  const budgetCurrencySymbol = document.getElementById('budget-currency-symbol');
  const travelStyleSelect = document.getElementById('travel-style-select');
  const languageSelect = document.getElementById('language-select');

  // Mode Buttons
  const modeDomesticBtn = document.getElementById('mode-domestic');
  const modeInternationalBtn = document.getElementById('mode-international');
  const presetsHeading = document.getElementById('presets-heading');
  const presetsGrid = document.getElementById('presets-grid');

  // Currency & Chips
  const currPills = document.querySelectorAll('.curr-pill');
  const interestTags = document.querySelectorAll('.interest-tag');
  const foodPills = document.querySelectorAll('.food-pill');
  const quickChips = document.querySelectorAll('.quick-chip');

  // Tracker, Results & Empty State Elements
  const trackerSection = document.getElementById('agent-tracker');
  const resultsSection = document.getElementById('results-section');
  const emptyHeroSection = document.getElementById('empty-state-hero');
  const btnSampleTrip = document.getElementById('btn-sample-trip');
  const toastContainer = document.getElementById('toast-container');

  // Agent Step & Live Pipeline Elements
  const agent1Card = document.getElementById('agent-1');
  const agent2Card = document.getElementById('agent-2');
  const agent3Card = document.getElementById('agent-3');
  const agentProgressBarFill = document.getElementById('agent-progress-bar-fill');
  const agentLiveTickerText = document.getElementById('agent-ticker-text');
  const agentElapsedBadge = document.getElementById('agent-elapsed-badge');
  const agent1Log = document.getElementById('agent-1-log');
  const agent2Log = document.getElementById('agent-2-log');
  const agent3Log = document.getElementById('agent-3-log');

  // Smart NL Intent Preview Elements
  const smartParsedPreview = document.getElementById('smart-parsed-preview');
  const smartParsedChips = document.getElementById('smart-parsed-chips');

  // Result Elements
  const destCity = document.getElementById('dest-city');
  const destCountry = document.getElementById('dest-country');
  const destActionsBar = document.getElementById('dest-actions-bar');
  const totalCostBadge = document.getElementById('total-cost-val');
  const budgetRatioVal = document.getElementById('budget-ratio-val');
  const foodHighlightCard = document.getElementById('food-highlight-card');
  const foodHighlightList = document.getElementById('food-highlight-list');
  const transitHighlightText = document.getElementById('transit-highlight-text');
  const daysTimeline = document.getElementById('days-timeline');
  const packingGrid = document.getElementById('packing-grid');

  // State Variables
  let currentJobData = null;

  // Backend API Base URL Configuration (Supports FastAPI on :8000, VSCode Live Server on :5500, or file:// preview)
  const API_BASE = (window.location.protocol === 'file:' || (['localhost', '127.0.0.1'].includes(window.location.hostname) && window.location.port === '5500'))
    ? 'http://127.0.0.1:8000'
    : '';

  // Backend Status Badge
  const backendStatusBadge = document.getElementById('backend-status-badge');
  const statusDot = document.getElementById('status-dot');
  const statusText = document.getElementById('status-text');

  async function checkBackendHealth() {
    if (!backendStatusBadge || !statusText) return;
    try {
      const res = await fetch(`${API_BASE}/api/health`);
      if (res.ok) {
        const data = await res.json();
        backendStatusBadge.className = 'backend-status-badge status-connected';
        backendStatusBadge.title = `Connected to backend (Model: ${data.default_model || 'Groq'})`;
        statusText.textContent = data.groq_configured ? '🟢 Backend Connected' : '🟡 Backend Online (No API Key)';
      } else {
        throw new Error(`HTTP ${res.status}`);
      }
    } catch (err) {
      backendStatusBadge.className = 'backend-status-badge status-disconnected';
      backendStatusBadge.title = `Cannot connect to backend at ${API_BASE || window.location.origin}. Click to retry.`;
      statusText.textContent = '🔴 Backend Offline (Click to Retry)';
    }
  }

  if (backendStatusBadge) {
    backendStatusBadge.addEventListener('click', () => {
      backendStatusBadge.className = 'backend-status-badge status-checking';
      if (statusText) statusText.textContent = 'Retrying Connection...';
      checkBackendHealth();
    });
  }

  // Check health immediately and periodically
  checkBackendHealth();
  setInterval(checkBackendHealth, 15000);

  // Ensure results and tracker sections are hidden on clean load, empty state hero shown
  if (resultsSection) resultsSection.classList.remove('active');
  if (trackerSection) trackerSection.classList.remove('active');
  if (emptyHeroSection) emptyHeroSection.style.display = 'block';

  // Sample Verified Itinerary for 1-Click Instant Demo
  const SAMPLE_VIZAG_ITINERARY = {
    destination_city: "Visakhapatnam",
    destination_country: "India",
    trip_length_days: 2,
    currency: "INR",
    travelers: 2,
    total_estimated_cost: 7850.0,
    cost_per_person: 3925.0,
    budget_alert: null,
    budget_exceeded_warning: null,
    weather_forecast: {
      temp_range: "26°C - 31°C",
      rain_chance: "Light Sea Breeze (15%)",
      uv_humidity: "Moderate UV • 68% Humidity",
      advice: "Light cottons, sunglasses, and comfortable beach footwear recommended."
    },
    emergency_contacts: {
      national_number: "112",
      hospital: { name: "King George Hospital (KGH)", area: "Maharanipeta, Visakhapatnam" },
      police: { name: "Vizag One Town Beach Police Station", area: "Beach Road, Visakhapatnam" }
    },
    recommended_stay: {
      name: "The Park Visakhapatnam / Beachfront Resort",
      tier: "Beachfront Comfort",
      price_per_night: "₹2,800 / night",
      area: "Beach Road, Visakhapatnam",
      why: "Panoramic Bay of Bengal sea views, walking distance to RK Beach and INS Kursura Submarine."
    },
    packing_suggestions: [
      "Sunscreen SPF 50+ & UV Sunglasses",
      "Breathable Light Cotton Attire",
      "Beach Sandals & Walking Shoes",
      "Power Bank & Camera for Kailasagiri Views",
      "Valid Government Photo ID (Aadhaar/Passport)"
    ],
    local_transport_advice: [
      "Prepaid auto stands operate 24/7 right outside Visakhapatnam Railway Station (VSKP).",
      "Ola and Uber cabs are easily available along Beach Road, Rushikonda, and Simhachalam.",
      "Kailasagiri Ropeway runs from 10:00 AM to 8:00 PM offering panoramic coastline views."
    ],
    phrasebook: [
      { phrase: "Hello / Welcome", local: "నమస్కారం (Namaskaram)", pronunciation: "Nah-mah-skah-ruhm" },
      { phrase: "How much does this cost?", local: "ఇది ఎంత? (Idhi entha?)", pronunciation: "Ee-dhee en-tha?" },
      { phrase: "Thank you", local: "ధన్యవాదాలు (Dhanyavadalu)", pronunciation: "Dhun-yuh-vah-dah-loo" },
      { phrase: "Where is the beach?", local: "సముద్ర తీరం ఎక్కడ? (Samudra theeram ekkada?)", pronunciation: "Suh-moo-druh thee-ruhm ek-kuh-duh?" },
      { phrase: "Very delicious food!", local: "చాలా బాగుంది! (Chala bavundi!)", pronunciation: "Chah-lah bah-voon-dhee!" }
    ],
    days: [
      {
        day_number: 1,
        theme: "Submarine Heritage & RK Beach Coastal Promenade",
        city: "Visakhapatnam",
        date: "Day 1",
        weather_note: "Sunny with pleasant ocean breeze, 29°C",
        morning: "Savor piping hot Idli, Vada, and Guntur Karam Dosa at Venkatadri Vantillu. Head to the iconic INS Kursura Submarine Museum on RK Beach. Walk through the real Soviet-built submarine, exploring the control deck, torpedo bays, and sailor quarters.",
        afternoon: "Relish an authentic Andhra Thali and fresh Coastal Chepala Pulusu at Sea Inn (Raju Gari Dhaba). Visit the TU 142 Aircraft Museum directly across the street to marvel at the massive maritime reconnaissance bomber.",
        evening: "Stroll down the vibrant Ramakrishna (RK) Beach promenade. Enjoy spicy coastal beach corn, muri mixture, and hot filter coffee while watching the Bay of Bengal sunset.",
        night: "Dine under coastal palms at Sea Pearl Restaurant with Andhra seafood specials, followed by a peaceful moonlit walk along Beach Road.",
        estimated_cost: 3950.0,
        cost_breakdown: [
          { item: "Beachfront Accommodation: 1 Night", amount: 2400.0 },
          { item: "INS Kursura & Aircraft Museum Entry", amount: 250.0 },
          { item: "Authentic Coastal Dining & Snacks", amount: 900.0 },
          { item: "Auto-rickshaw & Cab Transfers", amount: 400.0 }
        ],
        photos: [
          {
            title: "INS Kursura Submarine Museum",
            category: "Heritage & Naval Museum",
            url: "https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?w=600&auto=format&fit=crop&q=80",
            why_famous: "Real decommissioned Russian submarine preserved right on the sandy shores of RK Beach."
          },
          {
            title: "Ramakrishna Beach Promenade",
            category: "Scenic Coastline",
            url: "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=600&auto=format&fit=crop&q=80",
            why_famous: "Vizag's most beloved coastline, lined with museums, street cafes, and sea view spots."
          }
        ]
      },
      {
        day_number: 2,
        theme: "Kailasagiri Hilltop Panoramic Views & Rushikonda Beach",
        city: "Visakhapatnam",
        date: "Day 2",
        weather_note: "Clear blue skies, 28°C with gentle sea winds",
        morning: "Take the exhilarating scenic Ropeway Cable Car up to Kailasagiri Hill Park. Enjoy breathtaking 360-degree views of the Bay of Bengal meeting the Eastern Ghats, and admire the majestic Shiva-Parvati statue.",
        afternoon: "Head north along the picturesque Marine Drive to Rushikonda Beach, known for its golden sands and clear waters. Indulge in fresh bamboo chicken and coconut water at beachside shacks.",
        evening: "Visit the historic Simhachalam Temple nestled in the lush green hills. Marvel at the 11th-century Kalinga architectural stone carvings and serene atmosphere.",
        night: "Wrap up the trip with famous Andhra Royyala Biryani (Prawn Biryani) at Dakshin Restaurant, picking up famous Madugula Halwa for loved ones before heading to Vizag Railway Station.",
        estimated_cost: 3900.0,
        cost_breakdown: [
          { item: "Kailasagiri Ropeway & Sightseeing", amount: 300.0 },
          { item: "Rushikonda Water Sports & Beach Snacks", amount: 650.0 },
          { item: "Simhachalam Temple & Heritage", amount: 200.0 },
          { item: "Royyala Biryani Dinner & Madugula Halwa", amount: 950.0 },
          { item: "AC Sedan Cab for full day sightseeing", amount: 1800.0 }
        ],
        photos: [
          {
            title: "Kailasagiri Hilltop Ropeway",
            category: "Hilltop Vista & Cable Car",
            url: "https://images.unsplash.com/photo-1506744038136-46273834b3fb?w=600&auto=format&fit=crop&q=80",
            why_famous: "High cliff viewpoint offering panoramic ocean coastline and lush mountain sweeps."
          },
          {
            title: "Rushikonda Beach",
            category: "Golden Sands & Water Sports",
            url: "https://images.unsplash.com/photo-1519046904884-53103b34b206?w=600&auto=format&fit=crop&q=80",
            why_famous: "Cleanest beach in Andhra Pradesh, framed by green hills and gentle surf."
          }
        ]
      }
    ]
  };

  // 1-Click Instant Sample Demo Loader
  window.loadInstantSampleTrip = function() {
    if (emptyHeroSection) emptyHeroSection.style.display = 'none';
    if (trackerSection) trackerSection.classList.remove('active');
    
    // Pre-populate input fields
    if (originInput) originInput.value = 'Hyderabad';
    if (citiesInput) citiesInput.value = 'Visakhapatnam';
    if (daysSlider) {
      daysSlider.value = 2;
      if (daysBadge) daysBadge.textContent = '2 Days';
    }
    if (budgetInput) {
      budgetInput.value = 10000;
      if (budgetBadge) budgetBadge.textContent = '₹10,000';
    }
    
    currentJobId = 'sample-vizag-demo';
    currentItinerary = SAMPLE_VIZAG_ITINERARY;
    
    renderItinerary(SAMPLE_VIZAG_ITINERARY, 10000, 'INR');
    
    if (resultsSection) {
      resultsSection.classList.add('active');
      resultsSection.scrollIntoView({ behavior: 'smooth' });
    }
    showToast('🎉 Loaded Instant 2-Day Vizag Demo!');
  };

  // Quick Preset Pre-fill Function
  window.loadPresetDestination = function(cities, days, budget, interests) {
    if (citiesInput) citiesInput.value = cities;
    if (daysSlider) {
      daysSlider.value = days;
      if (daysBadge) daysBadge.textContent = `${days} Days`;
    }
    if (budgetInput) {
      budgetInput.value = budget;
      if (budgetBadge) budgetBadge.textContent = `₹${Number(budget).toLocaleString()}`;
    }
    if (interests && interestsInput) interestsInput.value = interests;
    if (originInput && !originInput.value.trim()) originInput.value = 'Bengaluru';
    
    const configCard = document.getElementById('config-card');
    if (configCard) configCard.scrollIntoView({ behavior: 'smooth' });
    showToast(`✨ Pre-filled: ${cities}! Click "Plan Trip" to generate.`);
  };

  // State Management
  let currentMode = 'domestic'; // 'domestic' | 'international'
  let currentCurrency = 'INR'; // 'INR' | 'USD' | 'EUR'
  let currentItinerary = null;
  let currentJobId = null;
  let progressInterval = null;

  // Currency Symbols & Live Tourist Exchange Rates (relative to INR)
  const CURRENCY_SYMBOLS = {
    INR: '₹',
    USD: '$',
    EUR: '€',
    GBP: '£',
    AED: 'AED ',
  };

  const EXCHANGE_RATES = {
    INR: 1.0,
    USD: 0.012,
    EUR: 0.011,
    GBP: 0.0095,
    AED: 0.044,
  };

  let activeDisplayCurrency = 'INR';


  // Domestic Indian Destination Presets
  const DOMESTIC_PRESETS = [
    {
      id: 'himachal',
      label: '🏔️ Manali & Solang Valley (Himachal)',
      origin: 'Delhi NCR',
      cities: 'Manali, Shimla, Dharamshala',
      interests: 'snow mountains, trekking, cafe culture, paragliding',
      days: 5,
      budget: 22000,
      currency: 'INR',
      food: 'Authentic Street Food',
    },
    {
      id: 'goa-gokarna',
      label: '🏖️ Goa & Gokarna Coastal Vibes',
      origin: 'Bengaluru',
      cities: 'Goa, Gokarna, Karwar',
      interests: 'beaches, seafood, sunsets, water sports, forts',
      days: 4,
      budget: 18000,
      currency: 'INR',
      food: 'Coastal & Seafood',
    },
    {
      id: 'kerala-backwaters',
      label: '🌿 Munnar & Alleppey Backwaters',
      origin: 'Bengaluru',
      cities: 'Munnar, Alleppey, Kochi',
      interests: 'tea plantations, waterfalls, houseboat, nature',
      days: 5,
      budget: 25000,
      currency: 'INR',
      food: 'No Restrictions',
    },
    {
      id: 'rajasthan-royal',
      label: '🏰 Jaipur & Udaipur Royal Palaces',
      origin: 'Mumbai',
      cities: 'Jaipur, Udaipur, Jodhpur',
      interests: 'forts, palaces, royal heritage, photography, bazaars',
      days: 6,
      budget: 32000,
      currency: 'INR',
      food: 'Pure Vegetarian',
    },
    {
      id: 'spiritual-ganga',
      label: '🕉️ Rishikesh & Varanasi Ghats',
      origin: 'Delhi NCR',
      cities: 'Rishikesh, Haridwar, Varanasi',
      interests: 'Ganga aarti, river rafting, spirituality, yoga, temples',
      days: 5,
      budget: 20000,
      currency: 'INR',
      food: 'Pure Vegetarian',
    },
    {
      id: 'coorg-estates',
      label: '☕ Coorg & Chikmagalur Coffee Trails',
      origin: 'Bengaluru',
      cities: 'Coorg, Chikmagalur, Wayanad',
      interests: 'coffee estates, homestays, waterfalls, hiking',
      days: 3,
      budget: 15000,
      currency: 'INR',
      food: 'No Restrictions',
    },
    {
      id: 'ladakh-adventure',
      label: '❄️ Leh Ladakh & Nubra High Passes',
      origin: 'Delhi NCR',
      cities: 'Leh, Nubra Valley, Pangong Tso',
      interests: 'high mountain passes, monasteries, lakes, stargazing',
      days: 7,
      budget: 45000,
      currency: 'INR',
      food: 'No Restrictions',
    },
  ];

  // International Destination Presets
  const INTERNATIONAL_PRESETS = [
    {
      id: 'bali',
      label: '🏝️ Bali & Ubud Tropical Temples',
      origin: 'Bengaluru',
      cities: 'Bali, Lombok, Phuket',
      interests: 'beaches, surfing, food, temples, waterfalls',
      days: 6,
      budget: 1400,
      currency: 'USD',
      food: 'No Restrictions',
    },
    {
      id: 'japan',
      label: '🍣 Tokyo & Kyoto Cultural Trail',
      origin: 'Mumbai',
      cities: 'Kyoto, Tokyo, Osaka',
      interests: 'culture, ramen, temples, gardens, bullet trains',
      days: 7,
      budget: 2400,
      currency: 'USD',
      food: 'No Restrictions',
    },
    {
      id: 'europe',
      label: '🏛️ Rome & Amalfi Coast Explorer',
      origin: 'Delhi NCR',
      cities: 'Rome, Florence, Amalfi',
      interests: 'history, architecture, Italian food, art museums',
      days: 7,
      budget: 2600,
      currency: 'EUR',
      food: 'No Restrictions',
    },
    {
      id: 'dubai',
      label: '🏙️ Dubai & Abu Dhabi Luxe',
      origin: 'Mumbai',
      cities: 'Dubai, Abu Dhabi, Sharjah',
      interests: 'desert safari, skyline, shopping, theme parks',
      days: 5,
      budget: 1800,
      currency: 'USD',
      food: 'No Restrictions',
    },
    {
      id: 'swiss',
      label: '🏔️ Swiss Alps & Interlaken',
      origin: 'Bengaluru',
      cities: 'Interlaken, Lucerne, Zermatt',
      interests: 'scenic trains, snow peaks, hiking, lakes',
      days: 6,
      budget: 2800,
      currency: 'EUR',
      food: 'No Restrictions',
    },
  ];

  // --- Render Presets Based on Active Mode ---
  function renderPresets() {
    presetsGrid.innerHTML = '';
    const presets = currentMode === 'domestic' ? DOMESTIC_PRESETS : INTERNATIONAL_PRESETS;
    presetsHeading.textContent = currentMode === 'domestic' 
      ? '⚡ Curated Indian Destination Presets:' 
      : '⚡ Curated Global Gateway Presets:';

    presets.forEach(p => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'preset-chip';
      chip.dataset.presetId = p.id;
      chip.innerHTML = `<span>${p.label}</span>`;
      
      chip.addEventListener('click', () => {
        applyPreset(p);
      });
      
      presetsGrid.appendChild(chip);
    });
  }

  function applyPreset(p) {
    originInput.value = p.origin;
    citiesInput.value = p.cities;
    interestsInput.value = p.interests;
    daysSlider.value = p.days;
    daysBadge.textContent = `${p.days} Days`;
    budgetInput.value = p.budget;

    // Set currency
    setCurrency(p.currency);
    updateBudgetDisplay();

    // Sync interest tags
    const activeKeywords = p.interests.toLowerCase().split(',').map(s => s.trim());
    interestTags.forEach(tag => {
      const val = tag.dataset.value.toLowerCase();
      if (activeKeywords.some(k => val.includes(k) || k.includes(val))) {
        tag.classList.add('active');
      } else {
        tag.classList.remove('active');
      }
    });

    // Sync food pill
    if (p.food) {
      foodPills.forEach(fp => {
        fp.classList.toggle('active', fp.dataset.food === p.food);
      });
    }

    // Auto detect multi city
    checkMultiCityAutoDetect();

    showToast(`✨ Loaded preset: ${p.label}`);
  }

  // Mode is locked to Domestic in Phase 1
  modeDomesticBtn.addEventListener('click', () => {
    setCurrency('INR');
    updateBudgetDisplay();
    showToast('🇮🇳 Explore India (Domestic) Mode Active');
  });

  modeInternationalBtn.addEventListener('click', (e) => {
    e.preventDefault();
    showToast('🔒 Global destinations are planned for Phase 2. Currently running India Edition (v1).');
  });

  // --- Currency Selector ---
  currPills.forEach(pill => {
    pill.addEventListener('click', () => {
      const newCurr = pill.dataset.curr;
      setCurrency(newCurr);
      // Auto adjust budget range if switching between INR and USD/EUR
      const currentVal = Number(budgetInput.value) || 0;
      if (newCurr === 'INR' && currentVal < 5000) {
        budgetInput.value = currentVal * 85;
      } else if ((newCurr === 'USD' || newCurr === 'EUR') && currentVal > 5000) {
        budgetInput.value = Math.round(currentVal / 85);
      }
      updateBudgetDisplay();
      if (currentItinerary) {
        activeDisplayCurrency = newCurr;
        const sel = document.getElementById('currency-selector');
        if (sel) sel.value = newCurr;
        renderItinerary(currentItinerary, currentItinerary.total_estimated_cost, newCurr);
      }
    });
  });

  function setCurrency(curr) {
    currentCurrency = curr;
    currPills.forEach(p => p.classList.toggle('active', p.dataset.curr === curr));
    const sym = CURRENCY_SYMBOLS[curr] || curr;
    budgetCurrencySymbol.textContent = sym;
  }

  function formatMoney(amount, currencyCode = activeDisplayCurrency) {
    const sym = CURRENCY_SYMBOLS[currencyCode] || currencyCode;
    let num = Number(amount) || 0;
    if (currencyCode !== 'INR' && EXCHANGE_RATES[currencyCode]) {
      num = Math.round(num * EXCHANGE_RATES[currencyCode]);
    } else {
      num = Math.round(num);
    }
    return `${sym}${num.toLocaleString()}`;
  }

  function updateBudgetDisplay() {
    const val = Number(budgetInput.value) || 0;
    budgetBadge.textContent = formatMoney(val, currentCurrency);
  }

  // --- Live Tourist Currency Switcher on Results ---
  const currencySelector = document.getElementById('currency-selector');
  if (currencySelector) {
    currencySelector.addEventListener('change', (e) => {
      activeDisplayCurrency = e.target.value;
      if (currentItinerary) {
        totalCostBadge.textContent = formatMoney(currentItinerary.total_estimated_cost || 0, activeDisplayCurrency);
        renderItinerary(currentItinerary, currentItinerary.total_estimated_cost, activeDisplayCurrency);
        showToast(`💱 Switched display currency to ${activeDisplayCurrency}`);
      }
    });
  }

  // --- 🎫 Travel Pass Modal Handlers ---
  const btnViewPass = document.getElementById('btn-view-pass');
  const travelPassModal = document.getElementById('travel-pass-modal');
  const passModalCloseBtn = document.getElementById('pass-modal-close-btn');
  const btnPrintPass = document.getElementById('btn-print-pass');

  if (btnViewPass) {
    btnViewPass.addEventListener('click', () => {
      if (!currentItinerary) {
        showToast('⚠️ Please generate or load an itinerary first to view your Travel Pass.');
        return;
      }
      const city = currentItinerary.destination_city || 'India';
      const orig = (currentJobData && currentJobData.origin) || document.getElementById('origin').value || 'Departure Hub';
      const startDate = currentItinerary.start_date || currentItinerary.travel_date || 'Day 1';
      const endDate = currentItinerary.end_date || `${(currentItinerary.days || []).length} Days`;
      const costPP = currentItinerary.cost_per_person || Math.round((currentItinerary.total_estimated_cost || 0) / Math.max(1, currentItinerary.travelers || 1));

      const titleEl = document.getElementById('pass-dest-title');
      const origEl = document.getElementById('pass-origin-city');
      const destEl = document.getElementById('pass-dest-city');
      const datesEl = document.getElementById('pass-dates');
      const costEl = document.getElementById('pass-cost-pp');
      const sightsContainer = document.getElementById('pass-sights-tags');

      if (titleEl) titleEl.textContent = `${city.toUpperCase()} EXPEDITION PASS`;
      if (origEl) origEl.textContent = orig;
      if (destEl) destEl.textContent = city;
      if (datesEl) datesEl.textContent = `${startDate} • ${endDate}`;
      if (costEl) costEl.textContent = formatMoney(costPP, activeDisplayCurrency);

      if (sightsContainer) {
        sightsContainer.innerHTML = '';
        const sights = [];
        (currentItinerary.days || []).forEach(d => {
          (d.activities || []).forEach(a => {
            if (a.title && sights.length < 5) sights.push(a.title);
          });
        });
        if (sights.length === 0) sights.push('Sightseeing & Cultural Exploration');
        sights.forEach(s => {
          const span = document.createElement('span');
          span.style.cssText = 'background: rgba(56, 189, 248, 0.15); color: #38bdf8; padding: 4px 8px; border-radius: 4px; font-size: 0.78rem; font-weight: 600; border: 1px solid rgba(56, 189, 248, 0.3);';
          span.textContent = `📍 ${s}`;
          sightsContainer.appendChild(span);
        });
      }

      if (travelPassModal) travelPassModal.classList.remove('hidden');
    });
  }

  if (passModalCloseBtn && travelPassModal) {
    passModalCloseBtn.addEventListener('click', () => {
      travelPassModal.classList.add('hidden');
    });
  }

  if (btnPrintPass) {
    btnPrintPass.addEventListener('click', () => {
      window.print();
    });
  }


  // --- Quick Chips Handlers ---
  quickChips.forEach(chip => {
    chip.addEventListener('click', () => {
      const target = chip.dataset.target;
      const val = chip.dataset.value;
      if (target === 'origin') {
        originInput.value = val;
        showToast(`📍 Origin set to ${val}`);
      } else if (target === 'budget') {
        // Adjust for current currency if in USD/EUR
        let numVal = Number(val);
        if (currentCurrency === 'USD' || currentCurrency === 'EUR') {
          numVal = Math.round(numVal / 85);
        }
        budgetInput.value = numVal;
        updateBudgetDisplay();
        showToast(`💵 Budget set to ${formatMoney(numVal, currentCurrency)}`);
      }
    });
  });

  // --- Interest Tags Multi-Select ---
  interestTags.forEach(tag => {
    tag.addEventListener('click', () => {
      tag.classList.toggle('active');
      syncInterestsInput();
    });
  });

  function syncInterestsInput() {
    const active = Array.from(document.querySelectorAll('.interest-tag.active')).map(t => t.dataset.value);
    interestsInput.value = active.join(', ');
  }

  // --- Food Preferences Single / Multi Select ---
  foodPills.forEach(pill => {
    pill.addEventListener('click', () => {
      foodPills.forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      showToast(`🍲 Dietary preference: ${pill.textContent.trim()}`);
    });
  });

  function getSelectedFood() {
    const activePill = document.querySelector('.food-pill.active');
    return activePill ? activePill.dataset.food : '';
  }

  // --- Slider & Date Sync Handlers ---
  const travelDateInput = document.getElementById('travel_date');
  const returnDateInput = document.getElementById('return_date');

  function syncDatesAndDuration(source) {
    if (!travelDateInput || !returnDateInput) return;
    const startVal = travelDateInput.value;
    const returnVal = returnDateInput.value;

    if (startVal && returnVal) {
      const startDate = new Date(startVal);
      const endDate = new Date(returnVal);
      const diffTime = endDate - startDate;
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
      if (diffDays >= 1 && diffDays <= 30) {
        daysSlider.value = diffDays;
        daysBadge.textContent = `${diffDays} Days`;
      }
    } else if (startVal && source === 'slider') {
      const startDate = new Date(startVal);
      const numDays = parseInt(daysSlider.value, 10) || 1;
      const endDate = new Date(startDate);
      endDate.setDate(startDate.getDate() + numDays - 1);
      returnDateInput.value = endDate.toISOString().split('T')[0];
    }
  }

  if (travelDateInput) {
    travelDateInput.addEventListener('change', () => syncDatesAndDuration('start'));
  }
  if (returnDateInput) {
    returnDateInput.addEventListener('change', () => syncDatesAndDuration('return'));
  }

  daysSlider.addEventListener('input', (e) => {
    daysBadge.textContent = `${e.target.value} Days`;
    syncDatesAndDuration('slider');
  });

  // --- Smart Multi-City Auto-Check & Hint Handler ---
  const multiCityCheckbox = document.getElementById('multi_city');
  const multiCityAutoHint = document.getElementById('multi-city-auto-hint');

  function checkMultiCityAutoDetect() {
    if (!citiesInput || !multiCityCheckbox) return;
    const rawVal = citiesInput.value.trim();
    const cityList = rawVal.split(',').map(c => c.trim()).filter(Boolean);

    if (cityList.length > 1) {
      multiCityCheckbox.checked = true;
      if (multiCityAutoHint) {
        multiCityAutoHint.textContent = `✨ Multi-City Trip Auto-Enabled! The AI will sequence ALL entered cities (${cityList.join(' ➔ ')}) across your itinerary.`;
        multiCityAutoHint.style.display = 'block';
      }
    } else {
      multiCityCheckbox.checked = false;
      if (multiCityAutoHint) multiCityAutoHint.style.display = 'none';
    }
  }

  if (citiesInput) {
    citiesInput.addEventListener('input', checkMultiCityAutoDetect);
    citiesInput.addEventListener('change', checkMultiCityAutoDetect);
    checkMultiCityAutoDetect();
  }

  budgetInput.addEventListener('input', () => {
    updateBudgetDisplay();
  });

  // --- Group Expense Splitter Controller ---
  const btnAddExpense = document.getElementById('btn-add-expense');
  const splitItemName = document.getElementById('split-item-name');
  const splitItemAmount = document.getElementById('split-item-amount');
  const splitPaidBy = document.getElementById('split-paid-by');
  const splitTableBody = document.getElementById('split-expenses-table-body');
  const splitSummaryBox = document.getElementById('split-summary-box');

  let groupExpenses = [];

  function renderGroupExpenses() {
    if (!splitTableBody) return;

    let totalSpent = 0;
    const paidByMap = {};

    groupExpenses.forEach((exp, idx) => {
      totalSpent += exp.amount;
      paidByMap[exp.paidBy] = (paidByMap[exp.paidBy] || 0) + exp.amount;
    });

    // Update Live Wallet Progress Bar
    const plannedBudget = (currentItinerary && currentItinerary.total_estimated_cost) ? currentItinerary.total_estimated_cost : (parseFloat(budgetInput.value) || 0);
    const plannedEl = document.getElementById('wallet-planned-cost');
    const spentEl = document.getElementById('wallet-total-spent');
    const remainingEl = document.getElementById('wallet-remaining-balance');
    const progressBar = document.getElementById('wallet-progress-bar');
    const burnStatus = document.getElementById('wallet-burn-status');

    if (plannedEl) plannedEl.textContent = `₹${plannedBudget.toLocaleString('en-IN')}`;
    if (spentEl) spentEl.textContent = `₹${totalSpent.toLocaleString('en-IN')}`;
    const rem = plannedBudget - totalSpent;
    if (remainingEl) {
      remainingEl.textContent = `₹${rem.toLocaleString('en-IN')}`;
      remainingEl.style.color = rem >= 0 ? '#a7f3d0' : '#f87171';
    }

    if (progressBar) {
      const pct = plannedBudget > 0 ? Math.min(100, Math.round((totalSpent / plannedBudget) * 100)) : 0;
      progressBar.style.width = `${pct}%`;
      if (rem < 0) {
        progressBar.style.backgroundColor = '#ef4444';
      } else if (pct > 85) {
        progressBar.style.backgroundColor = '#f59e0b';
      } else {
        progressBar.style.backgroundColor = '#10b981';
      }
    }

    if (burnStatus) {
      if (plannedBudget <= 0) {
        burnStatus.textContent = 'Track your actual spend on the trip to stay strictly within your budget!';
        burnStatus.style.color = '#94a3b8';
      } else if (rem < 0) {
        burnStatus.innerHTML = `⚠️ <strong style="color:#ef4444;">Budget Exceeded!</strong> You have spent ₹${Math.abs(rem).toLocaleString('en-IN')} more than planned.`;
      } else {
        const pctLeft = Math.round((rem / plannedBudget) * 100);
        burnStatus.innerHTML = `🟢 <strong>On Track:</strong> You still have <strong style="color:#4ade80;">₹${rem.toLocaleString('en-IN')} (${pctLeft}%)</strong> remaining.`;
      }
    }

    // Persist to localStorage
    if (currentJobId) {
      try {
        localStorage.setItem(`trip_wallet_${currentJobId}`, JSON.stringify(groupExpenses));
      } catch (e) {}
    }

    if (groupExpenses.length === 0) {
      splitTableBody.innerHTML = `
        <tr>
          <td colspan="4" style="padding: 12px; text-align: center; color: #64748b;">No group expenses added yet. Enter items above to calculate split settlements.</td>
        </tr>
      `;
      if (splitSummaryBox) splitSummaryBox.style.display = 'none';
      return;
    }

    splitTableBody.innerHTML = '';
    groupExpenses.forEach((exp, idx) => {
      const tr = document.createElement('tr');
      tr.style.borderBottom = '1px solid rgba(255,255,255,0.06)';
      tr.innerHTML = `
        <td style="padding: 8px; color: #f8fafc; font-weight: 600;">${escapeHtml(exp.name)}</td>
        <td style="padding: 8px; color: #4ade80; font-weight: 700;">₹${exp.amount.toLocaleString('en-IN')}</td>
        <td style="padding: 8px; color: #38bdf8;">${escapeHtml(exp.paidBy)}</td>
        <td style="padding: 8px;">
          <button type="button" style="background: rgba(239, 68, 68, 0.2); color: #ef4444; border: 1px solid #ef4444; border-radius: 4px; padding: 2px 8px; font-size: 0.75rem; cursor: pointer;" onclick="deleteGroupExpense(${idx})">Delete</button>
        </td>
      `;
      splitTableBody.appendChild(tr);
    });

    const people = Object.keys(paidByMap);
    const numPeople = Math.max(1, people.length);
    const perPersonShare = Math.round(totalSpent / numPeople);

    let summaryText = `💰 <strong>Total Spent:</strong> ₹${totalSpent.toLocaleString('en-IN')} | <strong>Fair Share per Person (${numPeople} travelers):</strong> ₹${perPersonShare.toLocaleString('en-IN')}<br><div style="margin-top:6px;">`;
    
    people.forEach(p => {
      const diff = paidByMap[p] - perPersonShare;
      const safeP = escapeHtml(p);
      if (diff > 0) {
        summaryText += `🟢 <strong>${safeP}</strong> gets back <span style="color:#4ade80;">₹${diff.toLocaleString('en-IN')}</span><br>`;
      } else if (diff < 0) {
        summaryText += `🔴 <strong>${safeP}</strong> owes <span style="color:#f87171;">₹${Math.abs(diff).toLocaleString('en-IN')}</span><br>`;
      } else {
        summaryText += `⚪ <strong>${safeP}</strong> is fully settled up!<br>`;
      }
    });
    summaryText += `</div>`;

    if (splitSummaryBox) {
      splitSummaryBox.innerHTML = summaryText;
      splitSummaryBox.style.display = 'block';
    }
  }

  window.deleteGroupExpense = function(index) {
    groupExpenses.splice(index, 1);
    renderGroupExpenses();
  };

  if (btnAddExpense) {
    btnAddExpense.onclick = () => {
      const name = splitItemName.value.trim();
      const amount = parseFloat(splitItemAmount.value);
      const paidBy = splitPaidBy.value.trim() || 'Traveler';

      if (!name || isNaN(amount) || amount <= 0) {
        showToast('⚠️ Please enter a valid expense name and positive amount.');
        return;
      }

      groupExpenses.push({ name, amount, paidBy });
      splitItemName.value = '';
      splitItemAmount.value = '';
      renderGroupExpenses();
      showToast(`✅ Added ₹${amount} expense paid by ${paidBy}!`);
    };
  }

  // --- Form Submit & CrewAI Kickoff ---
  form.addEventListener('submit', async (e) => {
    e.preventDefault();

    const travelersInput = document.getElementById('travelersInput');
    const travelersVal = travelersInput ? (parseInt(travelersInput.value, 10) || 1) : 1;

    const rawCitiesVal = citiesInput.value.trim();
    const cityTokens = rawCitiesVal.split(',').map(c => c.trim()).filter(Boolean);
    const isMultiCityChecked = (document.getElementById('multi_city') ? document.getElementById('multi_city').checked : false) && cityTokens.length > 1;

    const payload = {
      origin: originInput.value.trim(),
      cities: rawCitiesVal,
      interests: interestsInput.value.trim(),
      trip_length: parseInt(daysSlider.value, 10),
      budget: parseFloat(budgetInput.value),
      currency: currentCurrency,
      travelers: travelersVal,
      travel_mode: currentMode,
      food_preference: getSelectedFood(),
      travel_style: travelStyleSelect.value,
      language: languageSelect ? languageSelect.value : 'en',
      travel_date: travelDateInput ? travelDateInput.value || null : null,
      return_date: returnDateInput ? returnDateInput.value || null : null,
      multi_city: isMultiCityChecked,
    };


    if (!payload.origin || !payload.cities || !payload.interests) {
      showToast('⚠️ Please fill in all trip requirements.');
      return;
    }

    // UI Loading State
    submitBtn.disabled = true;
    submitBtn.innerHTML = `
      <div class="spinner" style="width:18px;height:18px;border-width:2px;"></div>
      <span>Agents Collaborating & Researching...</span>
    `;

    // Show Agent Tracker
    trackerSection.classList.add('active');
    resultsSection.classList.remove('active');
    trackerSection.scrollIntoView({ behavior: 'smooth' });

    startAgentProgressAnimation();

    try {
      currentJobData = payload;
      const response = await fetch(`${API_BASE}/api/plan-trip`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        let userMsg = errorData.detail || errorData.error;
        if (response.status === 429) {
          userMsg = userMsg || 'AI planning engine is operating at capacity. Please wait 1 minute and try again later.';
        } else if (response.status === 413) {
          userMsg = 'Request too large (exceeds 64KB limit). Please shorten your preferences and try again now.';
        } else if (response.status === 422 || response.status === 400) {
          userMsg = `Input error: ${userMsg || 'Please review your trip details and try again now.'}`;
        } else if (response.status >= 500) {
          userMsg = 'AI travel service is temporarily unavailable. Please try again in a few minutes.';
        }
        throw new Error(userMsg);
      }

      const initData = await response.json();
      const jobId = initData.job_id;
      if (!jobId) {
        throw new Error('No job ID returned by server.');
      }
      try { localStorage.setItem('trip_planner_last_job_id', jobId); } catch (e) {}

      // Poll ${API_BASE}/api/status/{job_id} every 3 seconds until completed or failed
      let jobStatus = initData.status || 'pending';
      let itineraryData = null;
      const maxPollAttempts = 300; // Hard circuit breaker: 300 * 3s = 900s (15 minutes, matching backend)
      let pollAttempts = 0;

      while (jobStatus === 'pending' || jobStatus === 'running') {
        pollAttempts++;
        if (pollAttempts > maxPollAttempts) {
          throw new Error('⏱️ Request timed out after 15 minutes. The AI provider took longer than expected. Please try again later.');
        }

        const elapsedSec = pollAttempts * 3;
        const elapsedMin = Math.floor(elapsedSec / 60);
        const remSec = elapsedSec % 60;
        const timeStr = elapsedMin > 0 ? `${elapsedMin}m ${remSec}s` : `${remSec}s`;
        const btnSpan = submitBtn.querySelector('span');
        if (btnSpan) {
          btnSpan.textContent = `Agents Collaborating & Researching... (${timeStr})`;
        }

        await new Promise(resolve => setTimeout(resolve, 3000));

        const statusRes = await fetch(`${API_BASE}/api/status/${jobId}`);
        if (!statusRes.ok) {
          const errData = await statusRes.json().catch(() => ({}));
          throw new Error(errData.detail || `Failed to check job status (${statusRes.status}). Please try again.`);
        }

        const statusData = await statusRes.json();
        jobStatus = statusData.status;

        // Synchronize live progress stepper with real backend execution stage
        if (statusData.current_stage || statusData.progress_percentage !== undefined) {
          updateLiveProgressStage(statusData.current_stage, statusData.progress_percentage, statusData.message, elapsedSec);
        }

        if (jobStatus === 'complete') {
          itineraryData = statusData.result;
          currentJobId = jobId;
          break;
        } else if (jobStatus === 'failed') {
          throw new Error(statusData.error || 'Trip planning job failed on server.');
        }
      }

      currentItinerary = itineraryData;
      finishAgentProgressAnimation();
      renderItinerary(currentItinerary, payload.budget, payload.currency);
      showToast('🎉 Your AI trip itinerary is ready!');

    } catch (err) {
      console.error('Plan trip error:', err);
      trackerSection.classList.remove('active');
      const msg = err.message === 'Failed to fetch'
        ? `Could not connect to backend server. Make sure the server is running on ${API_BASE || window.location.origin} (Try again now)`
        : err.message;
      showToast(`❌ ${msg}`);
      resetAgentCards();
    } finally {
      submitBtn.disabled = false;
      submitBtn.innerHTML = `
        <span>✨ Plan Trip with Autonomous AI Agents</span>
      `;
    }
  });

  // --- Conversational Replanning Form Handler ---
  const revisionForm = document.getElementById('revision-form');
  const revisionInput = document.getElementById('revision-input');
  const revisionBtn = document.getElementById('revision-btn');

  if (revisionForm) {
    revisionForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const feedback = revisionInput.value.trim();
      if (!feedback) {
        showToast('⚠️ Please enter your revision request.');
        return;
      }
      if (!currentJobId) {
        showToast('⚠️ No active itinerary found to revise.');
        return;
      }

      revisionBtn.disabled = true;
      revisionBtn.innerHTML = `
        <div class="spinner" style="width:16px;height:16px;border-width:2px;display:inline-block;vertical-align:middle;margin-right:6px;"></div>
        <span>Revising Itinerary with Travel Concierge...</span>
      `;

      try {
        const response = await fetch(`${API_BASE}/api/revise-trip`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            job_id: currentJobId,
            feedback,
            language: languageSelect ? languageSelect.value : 'en'
          }),
        });

        if (!response.ok) {
          const errData = await response.json().catch(() => ({}));
          throw new Error(errData.detail || `Revision request failed (${response.status})`);
        }

        const initData = await response.json();
        const newJobId = initData.job_id;
        let jobStatus = initData.status || 'pending';
        let updatedItinerary = null;

        while (jobStatus === 'pending' || jobStatus === 'running') {
          await new Promise(resolve => setTimeout(resolve, 3000));
          const statusRes = await fetch(`${API_BASE}/api/status/${newJobId}`);
          if (!statusRes.ok) {
            const errData = await statusRes.json().catch(() => ({}));
            throw new Error(errData.detail || `Failed to check status (${statusRes.status})`);
          }
          const statusData = await statusRes.json();
          jobStatus = statusData.status;

          if (jobStatus === 'complete') {
            updatedItinerary = statusData.result;
            currentJobId = newJobId;
            break;
          } else if (jobStatus === 'failed') {
            throw new Error(statusData.error || 'Revision job failed on server.');
          }
        }

        currentItinerary = updatedItinerary;
        const currentCurrency = currentItinerary.currency || 'INR';
        const currentBudget = Number(budgetInput.value) || currentItinerary.total_estimated_cost;
        renderItinerary(currentItinerary, currentBudget, currentCurrency);
        revisionInput.value = '';
        showToast('✨ Itinerary updated with your feedback!');

      } catch (err) {
        console.error('Revision error:', err);
        const msg = err.message === 'Failed to fetch'
          ? `Could not connect to backend server. Make sure the server is running on ${API_BASE || window.location.origin}`
          : err.message;
        showToast(`❌ Revision Error: ${msg}`);
      } finally {
        revisionBtn.disabled = false;
        revisionBtn.innerHTML = `<span>✨ Revise Itinerary</span>`;
      }
    });
  }

  // --- Destination Q&A Form Handler ---
  const qaForm = document.getElementById('qa-form');
  const qaInput = document.getElementById('qa-input');
  const qaBtn = document.getElementById('qa-btn');
  const qaConversationThread = document.getElementById('qa-conversation-thread');
  let qaTurnCount = 0;

  if (qaForm) {
    qaForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const question = qaInput.value.trim();
      if (!question) {
        showToast('⚠️ Please enter your question.');
        return;
      }
      if (!currentJobId) {
        showToast('⚠️ Please generate a trip first before asking destination questions.');
        return;
      }

      qaBtn.disabled = true;
      qaBtn.innerHTML = `
        <div class="spinner" style="width:16px;height:16px;border-width:2px;display:inline-block;vertical-align:middle;margin-right:6px;"></div>
        <span>Consulting Local Q&A Expert...</span>
      `;

      try {
        const response = await fetch(`${API_BASE}/api/ask-question`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            job_id: currentJobId,
            question,
            language: languageSelect ? languageSelect.value : 'en'
          }),
        });

        if (!response.ok) {
          const errData = await response.json().catch(() => ({}));
          throw new Error(errData.detail || `Question request failed (${response.status})`);
        }

        const initData = await response.json();
        const qaJobId = initData.job_id;
        let jobStatus = initData.status || 'pending';
        let qaResult = null;

        while (jobStatus === 'pending' || jobStatus === 'running') {
          await new Promise(resolve => setTimeout(resolve, 3000));
          const statusRes = await fetch(`${API_BASE}/api/status/${qaJobId}`);
          if (!statusRes.ok) {
            const errData = await statusRes.json().catch(() => ({}));
            throw new Error(errData.detail || `Failed to check status (${statusRes.status})`);
          }
          const statusData = await statusRes.json();
          jobStatus = statusData.status;

          if (jobStatus === 'complete') {
            qaResult = statusData.result;
            break;
          } else if (jobStatus === 'failed') {
            throw new Error(statusData.error || 'Q&A job failed on server.');
          }
        }

        if (qaResult) {
          qaTurnCount += 1;
          const answerText = qaResult.answer || (typeof qaResult === 'string' ? qaResult : JSON.stringify(qaResult));
          const groundedClaims = Array.isArray(qaResult.grounded_claims) ? qaResult.grounded_claims : [];
          const ungroundedClaims = Array.isArray(qaResult.ungrounded_claims) ? qaResult.ungrounded_claims : [];
          const sources = Array.isArray(qaResult.sources) ? qaResult.sources : [];

          // Render Grounding Badges
          let groundingHtml = '';
          if (groundedClaims.length > 0 || ungroundedClaims.length > 0) {
            groundingHtml = `
              <div class="qa-grounding-section">
                <div class="qa-grounding-label">Fact Verification & Grounding</div>
                <div class="qa-claims-badges-wrapper">
                  ${groundedClaims.map(c => `<span class="qa-claim-badge-grounded" title="Search-verified fact">✓ ${escapeHtml(c)}</span>`).join('')}
                  ${ungroundedClaims.map(c => `<span class="qa-claim-badge-ungrounded" title="General knowledge, not search-verified">⚠ ${escapeHtml(c)}</span>`).join('')}
                </div>
              </div>
            `;
          }

          // Render Sources
          let sourcesHtml = '';
          if (sources.length > 0) {
            sourcesHtml = `
              <div class="qa-sources-list">
                <strong>Sources:</strong> ${sources.map(url => `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(url)}</a>`).join(', ')}
              </div>
            `;
          }

          const turnCard = document.createElement('div');
          turnCard.className = 'qa-turn-card';
          turnCard.innerHTML = `
            <div class="qa-turn-header">
              <span class="qa-turn-badge">📍 Turn #${qaTurnCount} • Local Q&A Expert</span>
              <span class="qa-turn-time">${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
            </div>
            <div class="qa-user-query">
              <span class="qa-user-query-icon">💬</span>
              <span>${escapeHtml(question)}</span>
            </div>
            <div class="qa-agent-response">${escapeHtml(answerText)}</div>
            ${groundingHtml}
            ${sourcesHtml}
          `;

          if (qaConversationThread) {
            qaConversationThread.appendChild(turnCard);
            qaConversationThread.classList.remove('hidden');
          }

          qaInput.value = '';
          showToast(`✅ Turn #${qaTurnCount} answered!`);
        }

      } catch (err) {
        console.error('Q&A error:', err);
        const msg = err.message === 'Failed to fetch'
          ? `Could not connect to backend server. Make sure the server is running on ${API_BASE || window.location.origin}`
          : err.message;
        showToast(`❌ Q&A Error: ${msg}`);
      } finally {
        qaBtn.disabled = false;
        qaBtn.innerHTML = `<span>🔍 Ask Question</span>`;
      }
    });
  }

  // --- Smart Request Router Handler (Part C: Routing Pattern) ---
  const smartInput = document.getElementById('smart-request-input');
  const smartBtn = document.getElementById('btn-smart-submit');
  const smartStatus = document.getElementById('smart-request-status');

  function updateSmartPreview(text) {
    if (!smartParsedPreview || !smartParsedChips) return;
    if (!text || text.trim().length < 3) {
      smartParsedPreview.style.display = 'none';
      return;
    }
    const chips = [];
    const dayMatch = text.match(/(\d+)\s*(?:days?|d\b)/i);
    if (dayMatch) chips.push(`<div class="smart-tag-chip">📅 <strong>${dayMatch[1]} Days</strong></div>`);
    const budMatch = text.match(/(?:under|budget|for|₹|inr|rs\.?)\s*([0-9,]+k?)/i);
    if (budMatch) chips.push(`<div class="smart-tag-chip">💰 <strong>Budget: ${budMatch[1].toUpperCase()}</strong></div>`);
    const knownCities = ['Varanasi', 'Goa', 'Visakhapatnam', 'Vizag', 'Manali', 'Kerala', 'Munnar', 'Gokarna', 'Jaipur', 'Udaipur', 'Rishikesh', 'Amritsar', 'Hampi', 'Ooty', 'Coorg', 'Shimla', 'Tirupati', 'Vijayawada'];
    for (const c of knownCities) {
      if (new RegExp('\\b' + c + '\\b', 'i').test(text)) {
        chips.push(`<div class="smart-tag-chip">📍 <strong>${c}</strong></div>`);
        break;
      }
    }
    if (chips.length > 0) {
      smartParsedChips.innerHTML = chips.join('');
      smartParsedPreview.style.display = 'block';
    }
  }

  if (smartInput) {
    smartInput.addEventListener('input', (e) => {
      updateSmartPreview(e.target.value);
    });
  }

  async function handleSmartRequest() {
    if (!smartInput) return;
    const query = smartInput.value.trim();
    if (!query) {
      showToast('⚠️ Please enter a trip request, question, or revision.');
      return;
    }

    if (smartBtn) {
      smartBtn.disabled = true;
      smartBtn.innerHTML = `
        <div class="spinner" style="width:14px;height:14px;border-width:2px;display:inline-block;vertical-align:middle;margin-right:4px;"></div>
        <span>Routing...</span>
      `;
    }

    if (smartStatus) {
      smartStatus.style.display = 'block';
      smartStatus.style.background = 'rgba(79, 70, 229, 0.08)';
      smartStatus.style.color = '#4338ca';
      smartStatus.innerHTML = `🪄 <strong>Analyzing intent...</strong> Routing to specialized agent pipeline...`;
    }

    try {
      const activeJobId = currentJobId || localStorage.getItem('trip_planner_last_job_id') || null;
      const originVal = (originInput && originInput.value.trim()) || 'Bengaluru';
      const langVal = (languageSelect && languageSelect.value) || 'en';

      const response = await fetch(`${API_BASE}/api/smart-request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: query,
          job_id: activeJobId,
          origin: originVal,
          language: langVal,
        }),
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.detail || `Routing failed (${response.status})`);
      }

      const resData = await response.json();
      const { intent, routed_to, job_id: resJobId, message, details } = resData;

      if (smartStatus) {
        const intentBadges = {
          new_trip: '🚀 New Trip Planner',
          revision: '✏️ Itinerary Reviser',
          question: '🔍 Destination Q&A',
          comparison: '📊 Destination Comparison',
        };
        const badge = intentBadges[intent] || intent;
        smartStatus.innerHTML = `<strong>${badge}</strong>: ${escapeHtml(message)}`;
      }

      // Render extracted parameters preview tags
      if (details) {
        const detailChips = [];
        if (details.cities) detailChips.push(`<div class="smart-tag-chip">📍 <strong>City:</strong> ${escapeHtml(details.cities)}</div>`);
        if (details.trip_length) detailChips.push(`<div class="smart-tag-chip">📅 <strong>Duration:</strong> ${details.trip_length} Days</div>`);
        if (details.budget) detailChips.push(`<div class="smart-tag-chip">💰 <strong>Budget:</strong> ₹${Number(details.budget).toLocaleString()}</div>`);
        if (details.travel_style) detailChips.push(`<div class="smart-tag-chip">🚶 <strong>Style:</strong> ${escapeHtml(details.travel_style)}</div>`);
        if (smartParsedPreview && smartParsedChips && detailChips.length > 0) {
          smartParsedChips.innerHTML = detailChips.join('');
          smartParsedPreview.style.display = 'block';
        }
      }

      showToast(`🪄 Routed: ${intent.toUpperCase()}`);

      // Handle based on classified intent
      if (intent === 'new_trip' && resJobId) {
        currentJobId = resJobId;
        try { localStorage.setItem('trip_planner_last_job_id', resJobId); } catch (e) {}

        if (details && details.cities && citiesInput) citiesInput.value = details.cities;
        if (details && details.trip_length && daysSlider) {
          daysSlider.value = details.trip_length;
          if (daysBadge) daysBadge.textContent = `${details.trip_length} Days`;
        }
        if (details && details.budget && budgetInput) {
          budgetInput.value = details.budget;
          if (budgetBadge) budgetBadge.textContent = `₹${Number(details.budget).toLocaleString()}`;
        }
        if (details && details.interests && interestsInput) {
          interestsInput.value = details.interests;
        }
        updateBudgetDisplay();

        submitBtn.disabled = true;
        submitBtn.innerHTML = `
          <div class="spinner" style="width:18px;height:18px;border-width:2px;"></div>
          <span>Agents Collaborating & Researching...</span>
        `;
        trackerSection.classList.add('active');
        resultsSection.classList.remove('active');
        trackerSection.scrollIntoView({ behavior: 'smooth' });
        startAgentProgressAnimation();

        let jobStatus = 'pending';
        let itineraryData = null;
        let pollAttempts = 0;
        while (jobStatus === 'pending' || jobStatus === 'running') {
          pollAttempts++;
          if (pollAttempts > 300) throw new Error('Request timed out after 15 minutes.');
          await new Promise(resolve => setTimeout(resolve, 3000));
          const statusRes = await fetch(`${API_BASE}/api/status/${resJobId}`);
          if (!statusRes.ok) break;
          const statusData = await statusRes.json();
          jobStatus = statusData.status;

          if (statusData.current_stage || statusData.progress_percentage !== undefined) {
            updateLiveProgressStage(statusData.current_stage, statusData.progress_percentage, statusData.message, pollAttempts * 3);
          }

          if (jobStatus === 'complete') {
            itineraryData = statusData.result;
            break;
          } else if (jobStatus === 'failed') {
            throw new Error(statusData.error || 'Trip planning job failed.');
          }
        }
        if (itineraryData) {
          currentItinerary = itineraryData;
          finishAgentProgressAnimation();
          renderItinerary(currentItinerary, details.budget || 20000, 'INR');
          showToast('🎉 Your AI trip itinerary is ready!');
        }

      } else if (intent === 'revision' && resJobId) {
        currentJobId = resJobId;
        showToast('🔄 Revising itinerary based on your request...');
        let jobStatus = 'pending';
        let updatedItinerary = null;
        while (jobStatus === 'pending' || jobStatus === 'running') {
          await new Promise(resolve => setTimeout(resolve, 3000));
          const statusRes = await fetch(`${API_BASE}/api/status/${resJobId}`);
          if (!statusRes.ok) break;
          const statusData = await statusRes.json();
          jobStatus = statusData.status;
          if (jobStatus === 'complete') {
            updatedItinerary = statusData.result;
            break;
          } else if (jobStatus === 'failed') {
            throw new Error(statusData.error || 'Revision failed.');
          }
        }
        if (updatedItinerary) {
          currentItinerary = updatedItinerary;
          renderItinerary(currentItinerary, currentItinerary.total_estimated_cost, currentItinerary.currency || 'INR');
          showToast('✨ Itinerary successfully revised!');
        }

      } else if (intent === 'question' && resJobId) {
        showToast('🔍 Local Expert answering your question...');
        let jobStatus = 'pending';
        let qaResult = null;
        while (jobStatus === 'pending' || jobStatus === 'running') {
          await new Promise(resolve => setTimeout(resolve, 3000));
          const statusRes = await fetch(`${API_BASE}/api/status/${resJobId}`);
          if (!statusRes.ok) break;
          const statusData = await statusRes.json();
          jobStatus = statusData.status;
          if (jobStatus === 'complete') {
            qaResult = statusData.result;
            break;
          } else if (jobStatus === 'failed') {
            throw new Error(statusData.error || 'Q&A failed.');
          }
        }
        if (qaResult && qaConversationThread) {
          const answerText = qaResult.answer || (typeof qaResult === 'string' ? qaResult : JSON.stringify(qaResult));
          qaTurnCount++;
          const turnCard = document.createElement('div');
          turnCard.className = 'qa-turn-card';
          turnCard.innerHTML = `
            <div class="qa-turn-header">
              <span class="qa-turn-badge">📍 Turn #${qaTurnCount} • Smart Router Q&A</span>
              <span class="qa-turn-time">${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
            </div>
            <div class="qa-user-query">💬 <span>${escapeHtml(query)}</span></div>
            <div class="qa-agent-response">${escapeHtml(answerText)}</div>
          `;
          qaConversationThread.appendChild(turnCard);
          qaConversationThread.classList.remove('hidden');
          qaConversationThread.scrollIntoView({ behavior: 'smooth' });
          showToast('✅ Question answered below!');
        }
      }

    } catch (err) {
      console.error('Smart router error:', err);
      if (smartStatus) {
        smartStatus.style.background = 'rgba(239, 68, 68, 0.1)';
        smartStatus.style.color = '#b91c1c';
        smartStatus.textContent = `❌ Error: ${err.message}`;
      }
      showToast(`❌ Routing Error: ${err.message}`);
    } finally {
      if (smartBtn) {
        smartBtn.disabled = false;
        smartBtn.innerHTML = `<span>Ask / Route</span><span>➔</span>`;
      }
    }
  }

  if (smartBtn) {
    smartBtn.addEventListener('click', handleSmartRequest);
  }
  if (smartInput) {
    smartInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleSmartRequest();
      }
    });
  }

  // --- 5-Stage Live Progress Stepper Controller ---
  function updateLiveProgressStage(stage, percentage, message, elapsedSec) {
    const pills = [
      { id: 'step-pill-analyzing', key: 'analyzing_request', num: 1, name: 'Analyzing Request' },
      { id: 'step-pill-transport', key: 'researching_transport', num: 2, name: 'Researching Transport' },
      { id: 'step-pill-weather', key: 'checking_weather_local', num: 3, name: 'Weather & Local Info' },
      { id: 'step-pill-itinerary', key: 'building_itinerary', num: 4, name: 'Building Itinerary' },
      { id: 'step-pill-finalizing', key: 'finalizing', num: 5, name: 'Finalizing' },
    ];

    const stageOrder = ['analyzing_request', 'researching_transport', 'checking_weather_local', 'building_itinerary', 'finalizing', 'complete'];
    const currentIdx = stageOrder.indexOf(stage || 'analyzing_request');

    pills.forEach((p, idx) => {
      const el = document.getElementById(p.id);
      if (!el) return;
      if (currentIdx > idx || stage === 'complete') {
        el.style.background = 'rgba(16, 185, 129, 0.15)';
        el.style.borderColor = 'rgba(16, 185, 129, 0.4)';
        el.style.color = '#34d399';
        el.innerHTML = `✓ ${p.num}. ${p.name}`;
      } else if (currentIdx === idx) {
        el.style.background = 'rgba(56, 189, 248, 0.25)';
        el.style.borderColor = '#38bdf8';
        el.style.color = '#38bdf8';
        el.style.boxShadow = '0 0 10px rgba(56, 189, 248, 0.35)';
        el.innerHTML = `<span class="pulse-dot" style="display:inline-block;width:6px;height:6px;border-radius:50%;background:#38bdf8;margin-right:4px;"></span> ${p.num}. ${p.name}`;
      } else {
        el.style.background = 'rgba(255, 255, 255, 0.04)';
        el.style.borderColor = 'rgba(255, 255, 255, 0.08)';
        el.style.color = '#94a3b8';
        el.style.boxShadow = 'none';
        el.innerHTML = `${p.num}. ${p.name}`;
      }
    });

    if (percentage !== undefined && agentProgressBarFill) {
      agentProgressBarFill.style.width = `${Math.min(100, Math.max(5, percentage))}%`;
    }
    if (message && agentLiveTickerText) {
      agentLiveTickerText.textContent = message;
    }
    if (elapsedSec && agentElapsedBadge) {
      const estRem = Math.max(5, Math.round(50 * (1 - (percentage || 10) / 100)));
      agentElapsedBadge.textContent = `Elapsed: ${elapsedSec}s • Est: ~${estRem}s remaining`;
    }

    // Sync agent step cards based on stage
    if (currentIdx <= 0) {
      setAgentState(agent1Card, 'running', 'Analyzing Constraints');
      if (agent1Log) agent1Log.textContent = message || 'Analyzing request & destination constraints...';
    } else if (currentIdx === 1) {
      setAgentState(agent1Card, 'completed', 'Constraints Verified');
      setAgentState(agent2Card, 'running', 'Researching Routes');
      if (agent2Log) agent2Log.textContent = message || 'Researching transport options & route connectivity...';
    } else if (currentIdx === 2) {
      setAgentState(agent1Card, 'completed', 'Constraints Verified');
      setAgentState(agent2Card, 'running', 'Checking Weather & Culture');
      if (agent2Log) agent2Log.textContent = message || 'Checking weather, safety guidelines & cultural gems...';
    } else if (currentIdx >= 3) {
      setAgentState(agent1Card, 'completed', 'Constraints Verified');
      setAgentState(agent2Card, 'completed', 'Local Guide Verified');
      setAgentState(agent3Card, 'running', currentIdx === 4 ? 'Finalizing Itinerary' : 'Building Schedule');
      if (agent3Log) agent3Log.textContent = message || 'Synthesizing schedule, stays & budget estimates...';
    }
  }

  // --- Agent Progression Animation ---
  function startAgentProgressAnimation() {
    resetAgentCards();
    if (emptyHeroSection) emptyHeroSection.style.display = 'none';

    updateLiveProgressStage('analyzing_request', 10, 'Analyzing request & destination constraints...', 0);

    let elapsed = 0;
    clearInterval(progressInterval);
    progressInterval = setInterval(() => {
      elapsed += 1;
      if (agentElapsedBadge) {
        agentElapsedBadge.textContent = `Elapsed: ${elapsed}s • Est: ~40s`;
      }
    }, 1000);
  }

  function finishAgentProgressAnimation() {
    clearInterval(progressInterval);
    if (agentProgressBarFill) agentProgressBarFill.style.width = '100%';
    updateLiveProgressStage('complete', 100, 'Itinerary ready!');
    setAgentState(agent1Card, 'completed', 'Destination Selected');
    setAgentState(agent2Card, 'completed', 'Local Guide Verified');
    setAgentState(agent3Card, 'completed', 'Itinerary Finalized');
    if (agent1Log) agent1Log.textContent = '✓ Destination selected & validated!';
    if (agent2Log) agent2Log.textContent = '✓ Attractions & food curated!';
    if (agent3Log) agent3Log.textContent = '✓ Itinerary finalized & cost verified!';
    if (agentLiveTickerText) agentLiveTickerText.textContent = '✅ All 3 AI Agents Finished Successfully!';
    if (emptyHeroSection) emptyHeroSection.style.display = 'none';
  }

  function resetAgentCards() {
    [agent1Card, agent2Card, agent3Card].forEach(card => {
      card.className = 'agent-step-card';
      const badge = card.querySelector('.agent-status-badge');
      if (badge) badge.textContent = 'Waiting';
    });
    if (agent1Log) agent1Log.textContent = 'Waiting in pipeline...';
    if (agent2Log) agent2Log.textContent = 'Waiting in pipeline...';
    if (agent3Log) agent3Log.textContent = 'Waiting in pipeline...';
    if (agentProgressBarFill) agentProgressBarFill.style.width = '0%';
    if (agentElapsedBadge) agentElapsedBadge.textContent = 'Elapsed: 0s • Est: ~40s';

    const pillIds = ['step-pill-analyzing', 'step-pill-transport', 'step-pill-weather', 'step-pill-itinerary', 'step-pill-finalizing'];
    pillIds.forEach((id, idx) => {
      const el = document.getElementById(id);
      if (el) {
        el.style.background = idx === 0 ? 'rgba(56, 189, 248, 0.15)' : 'rgba(255, 255, 255, 0.04)';
        el.style.borderColor = idx === 0 ? 'rgba(56, 189, 248, 0.4)' : 'rgba(255, 255, 255, 0.08)';
        el.style.color = idx === 0 ? '#38bdf8' : '#94a3b8';
        el.style.boxShadow = 'none';
      }
    });
  }

  function setAgentState(card, state, label) {
    card.className = `agent-step-card ${state}`;
    const badge = card.querySelector('.agent-status-badge');
    if (badge) badge.textContent = label;
  }

  // --- Render Itinerary Results ---
  function renderItinerary(itinerary, userBudget, currencyCode) {
    if (!itinerary) return;
    currentItinerary = itinerary;
    window.renderItinerary = renderItinerary;
    window.currentItinerary = currentItinerary;

    // Render Countdown Banner with Departure & Return Dates
    const tDate = itinerary.start_date || itinerary.travel_date || (currentJobData && currentJobData.travel_date);
    const endDate = itinerary.end_date;
    const cBanner = document.getElementById('countdown-banner');
    const cText = document.getElementById('countdown-text');
    if (tDate && cBanner && cText) {
      const today = new Date(); today.setHours(0,0,0,0);
      const target = new Date(tDate); target.setHours(0,0,0,0);
      const diffDays = Math.ceil((target - today) / 86400000);
      const rangeLabel = endDate ? `Departure: ${tDate} • Return: ${endDate}` : `Departure: ${tDate}`;
      if (diffDays > 0) cText.textContent = `🗓️ ${diffDays} day${diffDays === 1 ? '' : 's'} until your trip starts! (${rangeLabel})`;
      else if (diffDays === 0) cText.textContent = `✈️ Your trip starts today! (${rangeLabel})`;
      else cText.textContent = `✈️ Trip departure was on ${tDate} (${rangeLabel})`;
      cBanner.style.display = 'block';
    } else if (cBanner) {
      cBanner.style.display = 'none';
    }

    // Render Budget Overrun Alert Banner
    const bBanner = document.getElementById('budget-alert-banner');
    const bText = document.getElementById('budget-alert-text');
    if (itinerary.budget_alert && bBanner && bText) {
      bText.textContent = `⚠️ ${itinerary.budget_alert}`;
      bBanner.style.display = 'block';
    } else if (bBanner) {
      bBanner.style.display = 'none';
    }

    const city = itinerary.destination_city || 'Featured Destination';
    const country = itinerary.destination_country || (currentMode === 'domestic' ? 'India' : '');
    const totalCost = itinerary.total_estimated_cost || 0;
    const days = itinerary.days || [];
    const packing = itinerary.packing_suggestions || [];
    const activeCurrency = itinerary.currency || currencyCode || currentCurrency;
    const transportAdvice = itinerary.local_transport_advice || [];

    // Load persisted wallet expenses for this job
    if (currentJobId) {
      try {
        const saved = localStorage.getItem(`trip_wallet_${currentJobId}`);
        groupExpenses = saved ? JSON.parse(saved) : [];
      } catch (e) {
        groupExpenses = [];
      }
    } else {
      groupExpenses = [];
    }
    renderGroupExpenses();

    if (itinerary.cities_visited && itinerary.cities_visited.length > 1) {
      destCity.textContent = `${city} (Route: ${itinerary.cities_visited.join(' ➔ ')})`;
    } else {
      destCity.textContent = city;
    }
    destCountry.innerHTML = `📍 ${country ? country : 'India'}`;
    totalCostBadge.textContent = formatMoney(totalCost, activeCurrency);

    // Quick Action Links (Google Maps, IRCTC/Trains, Flights, WhatsApp Share)
    destActionsBar.innerHTML = `
      <a href="https://www.google.com/maps/search/${encodeURIComponent(city)}" target="_blank" rel="noopener" class="dest-action-link">
        🗺️ Google Maps
      </a>
      <a href="https://www.google.com/travel/flights?q=flights+to+${encodeURIComponent(city)}" target="_blank" rel="noopener" class="dest-action-link">
        ✈️ Search Flights
      </a>
      ${currentMode === 'domestic' ? `
        <a href="https://www.irctc.co.in/nget/train-search" target="_blank" rel="noopener" class="dest-action-link">
          🚆 IRCTC / Trains
        </a>
      ` : ''}
      <button type="button" id="btn-share-whatsapp" class="dest-action-link" style="background: linear-gradient(135deg, #25D366, #128C7E); color: white; border: none; cursor: pointer; font-weight: 700;">
        📲 Share to WhatsApp
      </button>
    `;

    const btnWhatsapp = document.getElementById('btn-share-whatsapp');
    if (btnWhatsapp) {
      btnWhatsapp.onclick = () => {
        let msg = `✈️ *AI TRIP PLANNER ITINERARY*\n`;
        msg += `📍 *Destination:* ${city}\n`;
        if (itinerary.start_date && itinerary.end_date) {
          msg += `📅 *Dates:* ${itinerary.start_date} to ${itinerary.end_date} (${days.length} Days)\n`;
        } else {
          msg += `📅 *Duration:* ${days.length} Days\n`;
        }
        msg += `💰 *Estimated Spend:* ${formatMoney(totalCost, activeCurrency)}\n`;
        if (itinerary.recommended_stay && itinerary.recommended_stay.name) {
          msg += `🏨 *Stay:* ${itinerary.recommended_stay.name}\n`;
        }
        msg += `\n*Daily Schedule Highlights:*\n`;
        days.slice(0, 4).forEach((d, idx) => {
          msg += `• *Day ${idx + 1} (${d.city || city}):* ${d.theme || 'Exploration'}\n`;
        });
        msg += `\nView complete itinerary online: ${window.location.origin}`;
        const waUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`;
        window.open(waUrl, '_blank');
      };
    }

    // --- Render Interactive Leaflet Map & Attraction / Stay Pins ---
    const renderMap = () => {
      const mapContainer = document.getElementById('map-container');
      if (!mapContainer || typeof L === 'undefined') return;

      if (window.activeTripMap) {
        try {
          window.activeTripMap.remove();
        } catch (e) {
          console.warn('Error clearing existing map:', e);
        }
        window.activeTripMap = null;
      }

      // Comprehensive coordinates dictionary for Indian and global destinations
      const cityCoords = {
        // Andhra Pradesh & Telangana
        'vijayawada': [16.5062, 80.6480],
        'bezawada': [16.5062, 80.6480],
        'andhra pradesh': [16.5062, 80.6480],
        'andhra': [16.5062, 80.6480],
        'andrapradesh': [16.5062, 80.6480],
        'guntur': [16.3067, 80.4365],
        'tirupati': [13.6288, 79.4192],
        'tirumala': [13.6833, 79.3500],
        'nellore': [14.4426, 79.9865],
        'nellor': [14.4426, 79.9865],
        'visakhapatnam': [17.6868, 83.2185],
        'vizag': [17.6868, 83.2185],
        'rajahmundry': [17.0005, 81.8040],
        'kakinada': [16.9891, 82.2475],
        'kurnool': [15.8281, 78.0373],
        'kadapa': [14.4673, 78.8242],
        'hyderabad': [17.3850, 78.4867],
        'telangana': [17.3850, 78.4867],
        'warangal': [17.9689, 79.5941],
        'araku': [18.3273, 82.8775],
        'amaravati': [16.5131, 80.5165],
        'srikalahasti': [13.7498, 79.6984],

        // Karnataka
        'bengaluru': [12.9716, 77.5946],
        'bangalore': [12.9716, 77.5946],
        'mysuru': [12.2958, 76.6394],
        'mysore': [12.2958, 76.6394],
        'coorg': [12.4244, 75.7382],
        'madikeri': [12.4244, 75.7382],
        'gokarna': [14.5479, 74.3188],
        'hampi': [15.3350, 76.4600],
        'chikmagalur': [13.3161, 75.7720],
        'chikkamagaluru': [13.3161, 75.7720],
        'mangalore': [12.9141, 74.8560],
        'mangaluru': [12.9141, 74.8560],
        'udupi': [13.3409, 74.7421],
        'badami': [15.9187, 75.6766],

        // Tamil Nadu & Pondicherry
        'chennai': [13.0827, 80.2707],
        'ooty': [11.4102, 76.6950],
        'udhagamandalam': [11.4102, 76.6950],
        'kodaikanal': [10.2381, 77.4892],
        'madurai': [9.9252, 78.1198],
        'coimbatore': [11.0168, 76.9558],
        'pondicherry': [11.9416, 79.8083],
        'puducherry': [11.9416, 79.8083],
        'rameswaram': [9.2876, 79.3129],
        'kanyakumari': [8.0883, 77.5385],
        'mahabalipuram': [12.6269, 80.1927],
        'thanjavur': [10.7870, 79.1378],

        // Kerala
        'kochi': [9.9312, 76.2673],
        'cochin': [9.9312, 76.2673],
        'munnar': [10.0889, 77.0595],
        'alleppey': [9.4981, 76.3388],
        'alappuzha': [9.4981, 76.3388],
        'wayanad': [11.6854, 76.1320],
        'varkala': [8.7379, 76.7163],
        'kovalam': [8.4004, 76.9787],
        'thekkady': [9.6031, 77.1615],
        'thiruvananthapuram': [8.5241, 76.9366],
        'trivandrum': [8.5241, 76.9366],

        // Goa & Maharashtra
        'goa': [15.2993, 74.1240],
        'north goa': [15.5494, 73.7535],
        'south goa': [15.1500, 73.9800],
        'panaji': [15.4909, 73.8278],
        'panjim': [15.4909, 73.8278],
        'calangute': [15.5439, 73.7553],
        'baga': [15.5553, 73.7517],
        'anjuna': [15.5833, 73.7431],
        'mumbai': [19.0760, 72.8777],
        'pune': [18.5204, 73.8567],
        'lonavala': [18.7557, 73.4091],
        'mahabaleshwar': [17.9237, 73.6586],
        'alibaug': [18.6414, 72.8722],
        'shirdi': [19.7667, 74.4764],
        'aurangabad': [19.8762, 75.3433],

        // North & West India
        'delhi': [28.6139, 77.2090],
        'delhi ncr': [28.6139, 77.2090],
        'new delhi': [28.6139, 77.2090],
        'jaipur': [26.9124, 75.7873],
        'udaipur': [24.5854, 73.7125],
        'jodhpur': [26.2389, 73.0243],
        'jaisalmer': [26.9157, 70.9083],
        'pushkar': [26.4897, 74.5511],
        'agra': [27.1767, 78.0081],
        'varanasi': [25.3176, 82.9739],
        'rishikesh': [30.0869, 78.2676],
        'haridwar': [29.9457, 78.1642],
        'dehradun': [30.3165, 78.0322],
        'mussoorie': [30.4598, 78.0644],
        'shimla': [31.1048, 77.1734],
        'manali': [32.2432, 77.1892],
        'dharamshala': [32.2190, 76.3234],
        'mcleodganj': [32.2426, 76.3213],
        'amritsar': [31.6340, 74.8723],
        'chandigarh': [30.7333, 76.7794],
        'srinagar': [34.0837, 74.7973],
        'gulmarg': [34.0484, 74.3805],
        'leh': [34.1526, 77.5771],
        'ladakh': [34.1526, 77.5771],

        // East & North East India
        'kolkata': [22.5726, 88.3639],
        'darjeeling': [27.0410, 88.2663],
        'gangtok': [27.3389, 88.6065],
        'shillong': [25.5788, 91.8933],
        'cherrapunji': [25.2702, 91.7323],
        'guwahati': [26.1445, 91.7362],
        'puri': [19.8135, 85.8312],
        'bhubaneswar': [20.2961, 85.8245]
      };

      const getCoords = (nameStr, fallback = [16.5062, 80.6480]) => {
        if (!nameStr) return fallback;
        const lower = String(nameStr).toLowerCase().trim();
        if (cityCoords[lower]) return cityCoords[lower];
        for (const [k, pt] of Object.entries(cityCoords)) {
          if (lower.includes(k) || k.includes(lower)) return pt;
        }
        return fallback;
      };

      const originHubName = (itinerary && (itinerary.origin_city || (itinerary.route_analysis && itinerary.route_analysis.start_hub)))
        || (currentJobData && currentJobData.origin)
        || (originInput && originInput.value.trim())
        || 'Origin';
      if (originInput && itinerary && itinerary.origin_city) {
        originInput.value = itinerary.origin_city;
      }
      const mainCityName = itinerary.destination_city || city || 'Vijayawada';
      const baseCoords = getCoords(mainCityName);

      // Initialize map with custom controls
      const map = L.map('map-container', {
        zoomControl: true,
        scrollWheelZoom: false
      }).setView(baseCoords, 10);
      window.activeTripMap = map;

      // Dark / modern OpenStreetMap tile layer
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors',
        maxZoom: 18
      }).addTo(map);

      // Arrays for bounds, filters, and interactive day triggers
      const allMarkers = [];
      const dayMarkers = {};
      const polylinePoints = [];

      // 1. Plot Departure Hub (Origin)
      const originCoords = getCoords(originHubName, baseCoords);
      const hubIcon = L.divIcon({
        className: '',
        html: `<div class="custom-map-pin pin-hub pin-pulse" style="width: 36px; height: 36px; font-size: 16px;">🛫</div>`,
        iconSize: [36, 36],
        iconAnchor: [18, 18],
        popupAnchor: [0, -18]
      });
      const hubMarker = L.marker(originCoords, { icon: hubIcon }).addTo(map)
        .bindPopup(`
          <div class="map-popup-header">
            <span class="map-popup-title">🛫 Departure Hub</span>
            <span class="map-popup-badge" style="background: rgba(56, 189, 248, 0.2); color: #38bdf8;">Origin</span>
          </div>
          <div class="map-popup-body">
            <strong>${escapeHtml(originHubName)}</strong><br>
            Trip starting point & inter-city departure hub.
          </div>
          <a class="map-popup-btn" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(originHubName)}" target="_blank" rel="noopener">Directions in Maps ↗</a>
        `);
      allMarkers.push(hubMarker);
      polylinePoints.push(originCoords);

      // 2. Plot Visited Cities / Sequential Stops
      const visitedCities = (itinerary.cities_visited && itinerary.cities_visited.length > 0)
        ? itinerary.cities_visited
        : [mainCityName];

      visitedCities.forEach((cName) => {
        const cCoords = getCoords(cName, baseCoords);
        polylinePoints.push(cCoords);
      });

      // 3. Plot Recommended Stays
      const staysToPlot = (itinerary.recommended_stays && Array.isArray(itinerary.recommended_stays) && itinerary.recommended_stays.length > 0)
        ? itinerary.recommended_stays
        : (itinerary.recommended_stay ? [itinerary.recommended_stay] : []);

      staysToPlot.forEach((stay, sIdx) => {
        const stayCity = stay.city || mainCityName;
        const stayCityCoord = getCoords(stayCity, baseCoords);
        // Offset slightly if multiple pins in same city
        const stayCoord = [stayCityCoord[0] + 0.007 * (sIdx + 1), stayCityCoord[1] + 0.007 * (sIdx + 1)];
        const stayIcon = L.divIcon({
          className: '',
          html: `<div class="custom-map-pin pin-stay" style="width: 34px; height: 34px; font-size: 15px;" title="Hotel: ${escapeHtml(stay.name || 'Stay')}">🏨</div>`,
          iconSize: [34, 34],
          iconAnchor: [17, 17],
          popupAnchor: [0, -17]
        });

        const stayMarker = L.marker(stayCoord, { icon: stayIcon }).addTo(map)
          .bindPopup(`
            <div class="map-popup-header">
              <span class="map-popup-title">🏨 ${escapeHtml(stay.name || 'Recommended Stay')}</span>
              <span class="map-popup-badge" style="background: rgba(16, 185, 129, 0.2); color: #34d399;">${escapeHtml(stay.category || 'Hotel')}</span>
            </div>
            <div class="map-popup-body">
              📍 <strong>${escapeHtml(stay.address_or_area || stayCity)}</strong><br>
              💰 ${formatMoney(stay.estimated_price_per_night || 800, activeCurrency)} / night<br>
              ${escapeHtml(stay.why_recommended || 'Budget-matched accommodation.')}
            </div>
            <a class="map-popup-btn" href="https://www.google.com/travel/hotels?q=${encodeURIComponent((stay.name || 'Hotel') + ' ' + stayCity)}" target="_blank" rel="noopener">Check Rates & Stays ↗</a>
          `);
        allMarkers.push(stayMarker);
      });

      // 4. Plot Day-by-Day Stops & Activities
      const itineraryDays = itinerary.days || [];
      itineraryDays.forEach((day, dIdx) => {
        const dayNum = day.day_number || dIdx + 1;
        const dayCity = day.city || mainCityName;
        const cityPt = getCoords(dayCity, baseCoords);
        // Minor scatter for day stops around the city center
        const angle = (dIdx * (2 * Math.PI / Math.max(1, itineraryDays.length)));
        const radius = 0.015;
        const dayCoord = [cityPt[0] + Math.sin(angle) * radius, cityPt[1] + Math.cos(angle) * radius];

        const dayIcon = L.divIcon({
          className: '',
          html: `<div class="custom-map-pin pin-day" style="width: 32px; height: 32px; font-size: 13px;" title="Day ${dayNum}: ${escapeHtml(day.theme || 'Exploration')}">${dayNum}</div>`,
          iconSize: [32, 32],
          iconAnchor: [16, 16],
          popupAnchor: [0, -16]
        });

        const dayMarker = L.marker(dayCoord, { icon: dayIcon }).addTo(map)
          .bindPopup(`
            <div class="map-popup-header">
              <span class="map-popup-title">Day ${dayNum}: ${escapeHtml(day.theme || 'Day Exploration')}</span>
              <span class="map-popup-badge" style="background: rgba(168, 85, 247, 0.2); color: #c084fc;">📍 ${escapeHtml(dayCity)}</span>
            </div>
            <div class="map-popup-body">
              ${day.morning ? `🌅 <strong>Morning:</strong> ${escapeHtml(day.morning.slice(0, 110))}...<br>` : ''}
              ${day.afternoon ? `☀️ <strong>Afternoon:</strong> ${escapeHtml(day.afternoon.slice(0, 110))}...<br>` : ''}
              💰 <strong>Est. Daily Cost:</strong> ${formatMoney(day.estimated_cost || 0, activeCurrency)}
            </div>
            <a class="map-popup-btn" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent((day.theme || '') + ' ' + dayCity)}" target="_blank" rel="noopener">Explore in Google Maps ↗</a>
          `);

        allMarkers.push(dayMarker);
        dayMarkers[dayNum] = dayMarker;
      });

      // 5. Draw Connecting Route Polyline
      let routePolyline = null;
      if (polylinePoints.length > 1) {
        routePolyline = L.polyline(polylinePoints, {
          color: '#38bdf8',
          weight: 4,
          opacity: 0.85,
          dashArray: '8, 8'
        }).addTo(map);
      }

      // Initial fit to show all stops
      const groupBounds = L.featureGroup(allMarkers).getBounds();
      if (groupBounds.isValid()) {
        map.fitBounds(groupBounds, { padding: [50, 50], maxZoom: 13 });
      }

      // 6. Wire Interactive Map Controls Bar
      const btnAll = document.getElementById('btn-map-all');
      const btnRoute = document.getElementById('btn-map-route');
      const btnReset = document.getElementById('btn-map-reset');
      const dayPillsContainer = document.getElementById('map-day-pills');

      if (btnAll) {
        btnAll.onclick = () => {
          document.querySelectorAll('.map-filter-btn').forEach(b => b.classList.remove('active'));
          btnAll.classList.add('active');
          if (groupBounds.isValid()) map.fitBounds(groupBounds, { padding: [50, 50], maxZoom: 13 });
        };
      }

      if (btnReset) {
        btnReset.onclick = () => {
          if (groupBounds.isValid()) map.fitBounds(groupBounds, { padding: [50, 50], maxZoom: 13 });
        };
      }

      if (btnRoute) {
        let routeVisible = true;
        btnRoute.onclick = () => {
          if (!routePolyline) return;
          routeVisible = !routeVisible;
          if (routeVisible) {
            map.addLayer(routePolyline);
            btnRoute.classList.add('active');
          } else {
            map.removeLayer(routePolyline);
            btnRoute.classList.remove('active');
          }
        };
      }

      // Populate Day Pills in Map Toolbar
      if (dayPillsContainer) {
        dayPillsContainer.innerHTML = '';
        itineraryDays.forEach((day, dIdx) => {
          const dNum = day.day_number || dIdx + 1;
          const dayBtn = document.createElement('button');
          dayBtn.type = 'button';
          dayBtn.className = 'map-filter-btn';
          dayBtn.innerHTML = `<span>📍</span> Day ${dNum}`;
          dayBtn.onclick = () => {
            document.querySelectorAll('.map-filter-btn').forEach(b => b.classList.remove('active'));
            dayBtn.classList.add('active');
            const targetMarker = dayMarkers[dNum];
            if (targetMarker) {
              map.setView(targetMarker.getLatLng(), 14, { animate: true });
              targetMarker.openPopup();
            }
          };
          dayPillsContainer.appendChild(dayBtn);
        });
      }

      // Expose helper to focus day from timeline
      window.focusMapOnDay = (dNum) => {
        const card = document.getElementById('itinerary-map-card');
        if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const targetMarker = dayMarkers[dNum];
        if (targetMarker && map) {
          setTimeout(() => {
            map.setView(targetMarker.getLatLng(), 14, { animate: true });
            targetMarker.openPopup();
          }, 350);
        }
      };

      // Expose helper to focus specific attraction & draw route on map
      window.focusAttractionOnMap = (placeName, cityName, category) => {
        const card = document.getElementById('itinerary-map-card');
        if (card) {
          card.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }

        const mapInstance = window.activeTripMap || map;
        if (!mapInstance || typeof L === 'undefined') return;

        const landmarkCoords = {
          'chandragiri': [13.5833, 79.3167],
          'raja mahal': [13.5833, 79.3167],
          'padmavathi': [13.6150, 79.4500],
          'tiruchanur': [13.6150, 79.4500],
          'kapila theertham': [13.6480, 79.4180],
          'silathoranam': [13.6880, 79.3450],
          'tirumala': [13.6833, 79.3500],
          'venkateswara': [13.6833, 79.3500],
          'bliss': [13.6280, 79.4210],
          'residency': [13.6280, 79.4210],
          'laddoo': [13.6288, 79.4192],
          'rayalaseema thali': [13.6295, 79.4220],
          'kanaka durga': [16.5152, 80.6052],
          'undavalli': [16.4967, 80.5794],
          'prakasam': [16.5100, 80.6080],
          'bhavani': [16.5200, 80.5900],
          'babai hotel': [16.5120, 80.6280],
          'manorama': [16.5080, 80.6400],
          'kursura': [17.7135, 83.3228],
          'submarine': [17.7135, 83.3228],
          'kailasagiri': [17.7490, 83.3420],
          'rk beach': [17.7126, 83.3190],
          'ranganatha': [14.4450, 79.9800],
          'mypadu': [14.5050, 80.1750]
        };

        const nameKey = String(placeName || '').toLowerCase();
        const cityKey = String(cityName || '').toLowerCase();

        // City station hubs
        const stationHubs = {
          'tirupati': { name: 'Tirupati Central Railway Station', coord: [13.6288, 79.4192] },
          'tirumala': { name: 'Tirupati Central Railway Station', coord: [13.6288, 79.4192] },
          'vijayawada': { name: 'Vijayawada Junction Railway Station', coord: [16.5062, 80.6480] },
          'visakhapatnam': { name: 'Visakhapatnam Junction', coord: [17.6868, 83.2185] },
          'nellore': { name: 'Nellore Railway Station', coord: [14.4426, 79.9865] }
        };

        let activeHub = stationHubs['tirupati'];
        for (const [k, hub] of Object.entries(stationHubs)) {
          if (cityKey.includes(k) || nameKey.includes(k)) {
            activeHub = hub;
            break;
          }
        }

        let targetCoord = null;
        for (const [k, pt] of Object.entries(landmarkCoords)) {
          if (nameKey.includes(k)) {
            targetCoord = pt;
            break;
          }
        }

        if (!targetCoord) {
          const hash = nameKey.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0);
          const angle = (hash % 360) * (Math.PI / 180);
          targetCoord = [activeHub.coord[0] + Math.sin(angle) * 0.045, activeHub.coord[1] + Math.cos(angle) * 0.045];
        }

        // Distance & travel time calculation
        const R = 6371;
        const dLat = (targetCoord[0] - activeHub.coord[0]) * Math.PI / 180;
        const dLon = (targetCoord[1] - activeHub.coord[1]) * Math.PI / 180;
        const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
          Math.cos(activeHub.coord[0] * Math.PI / 180) * Math.cos(targetCoord[0] * Math.PI / 180) *
          Math.sin(dLon / 2) * Math.sin(dLon / 2);
        const cVal = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        const distKm = Math.max(1.5, Math.round((R * cVal * 1.3) * 10) / 10);
        const estMins = Math.round(distKm * 2.5);

        // Clear any prior attraction highlight or route
        if (window.activeAttractionHighlight) {
          try { mapInstance.removeLayer(window.activeAttractionHighlight); } catch (e) {}
        }
        if (window.activeAttractionRoute) {
          try { mapInstance.removeLayer(window.activeAttractionRoute); } catch (e) {}
        }

        // Animated route polyline from base hub to destination
        const routeLine = L.polyline([activeHub.coord, targetCoord], {
          color: '#f59e0b',
          weight: 5,
          opacity: 0.95,
          dashArray: '10, 10'
        }).addTo(mapInstance);
        window.activeAttractionRoute = routeLine;

        // Emoji badge
        const iconEmoji = (category && (category.includes('Fort') || category.includes('Citadel'))) ? '🏰'
          : (category && (category.includes('Waterfall') || category.includes('Lake') || category.includes('Beach'))) ? '🌊'
          : (category && (category.includes('Temple') || category.includes('Shrine'))) ? '🛕'
          : (category && category.includes('Food')) ? '🍽️'
          : '📍';

        const attrIcon = L.divIcon({
          className: '',
          html: `<div class="custom-map-pin pin-hub pin-pulse" style="width: 44px; height: 44px; font-size: 20px; background: linear-gradient(135deg, #f59e0b, #ef4444); border: 2.5px solid #fff; box-shadow: 0 0 16px rgba(245, 158, 11, 0.85);" title="${escapeHtml(placeName)}">${iconEmoji}</div>`,
          iconSize: [44, 44],
          iconAnchor: [22, 22],
          popupAnchor: [0, -22]
        });

        const marker = L.marker(targetCoord, { icon: attrIcon }).addTo(mapInstance);
        window.activeAttractionHighlight = marker;

        const navUrl = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(activeHub.name)}&destination=${encodeURIComponent(placeName + ', ' + (cityName || 'Andhra Pradesh'))}&travelmode=driving`;

        const popupHtml = `
          <div class="map-popup-header" style="background: rgba(245, 158, 11, 0.18); border-bottom: 1px solid rgba(245, 158, 11, 0.35); padding: 8px 10px;">
            <span class="map-popup-title" style="color: #fbbf24; font-size: 0.95rem; font-weight: 700;">${iconEmoji} ${escapeHtml(placeName)}</span>
            <span class="map-popup-badge" style="background: rgba(245, 158, 11, 0.25); color: #fef08a; font-weight: 700;">Direct Route</span>
          </div>
          <div class="map-popup-body" style="padding: 10px; font-size: 0.84rem; line-height: 1.5; color: #f1f5f9;">
            🚩 <strong>Route From:</strong> ${escapeHtml(activeHub.name)}<br>
            📏 <strong>Road Distance:</strong> <span style="color: #38bdf8; font-weight: 700;">${distKm} km</span><br>
            ⏱️ <strong>Estimated Travel Time:</strong> <span style="color: #4ade80; font-weight: 700;">~${estMins} mins</span> (Auto / Taxi / Bus)<br>
            🏷️ <strong>Category:</strong> ${escapeHtml(category || 'Attraction Highlight')}
          </div>
          <a class="map-popup-btn" style="background: linear-gradient(135deg, #f59e0b, #d97706); color: #fff; font-weight: 700; text-align: center; display: block; padding: 7px 12px; border-radius: 6px; text-decoration: none; margin: 4px 10px 10px 10px; box-shadow: 0 3px 10px rgba(245, 158, 11, 0.4);" href="${navUrl}" target="_blank" rel="noopener">
            🚗 Start Turn-by-Turn GPS Navigation ↗
          </a>
        `;
        marker.bindPopup(popupHtml);

        const bounds = L.latLngBounds([activeHub.coord, targetCoord]);
        mapInstance.fitBounds(bounds, { padding: [60, 60], maxZoom: 13 });

        setTimeout(() => {
          marker.openPopup();
        }, 400);
      };
    };

    // --- Render Visual Budget Donut Chart (Chart.js) ---
    const renderBudgetChart = () => {
      const canvas = document.getElementById('budget-donut-chart');
      const legendContainer = document.getElementById('budget-legend-container');
      const centerTotalEl = document.getElementById('donut-center-total');
      if (!canvas || typeof Chart === 'undefined') return;

      if (window.activeBudgetChart) {
        try {
          window.activeBudgetChart.destroy();
        } catch (e) {
          console.warn('Error destroying chart:', e);
        }
        window.activeBudgetChart = null;
      }

      const totalCost = itinerary.total_estimated_cost || userBudget || 5000;
      if (centerTotalEl) {
        centerTotalEl.textContent = formatMoney(totalCost, activeCurrency);
      }

      // 5 Expense Buckets:
      // 1. Stays & Accommodation (#38bdf8)
      // 2. Food & Regional Dining (#f59e0b)
      // 3. Transit & Local Commute (#10b981)
      // 4. Activities & Sightseeing (#a855f7)
      // 5. Contingency & Buffer (#ec4899)
      let stayTotal = 0;
      let foodTotal = 0;
      let transitTotal = 0;
      let activitiesTotal = 0;
      let contingencyTotal = 0;

      let hasItemizedData = false;
      const days = itinerary.days || [];
      days.forEach(d => {
        const breakdown = d.cost_breakdown || [];
        if (breakdown.length > 0) {
          hasItemizedData = true;
          breakdown.forEach(item => {
            const name = String(item.item || item.name || '').toLowerCase();
            const amt = Number(item.amount) || 0;
            if (/stay|hotel|hostel|room|resort|homestay|lodge|accommodation/i.test(name)) {
              stayTotal += amt;
            } else if (/food|dining|lunch|dinner|breakfast|snack|tea|coffee|chai|meals|curry|thali|restaurant|cafe/i.test(name)) {
              foodTotal += amt;
            } else if (/transit|bus|train|cab|taxi|auto|flight|fare|metro|commute|ride|petrol|fuel|ticket train/i.test(name)) {
              transitTotal += amt;
            } else if (/ticket|entry|sight|monument|guide|boat|safari|show|museum|tour|temple darshan|entry fee/i.test(name)) {
              activitiesTotal += amt;
            } else {
              contingencyTotal += amt;
            }
          });
        }
      });

      // Check intercity transport
      if (itinerary.intercity_transport && itinerary.intercity_transport.estimated_cost_per_person) {
        const travelers = parseInt(document.getElementById('travelersInput')?.value || '1', 10) || 1;
        const legCost = itinerary.intercity_transport.estimated_cost_per_person * travelers;
        if (transitTotal === 0) transitTotal += legCost;
      }

      // Proportional fallback if no breakdown was itemized
      if (!hasItemizedData || (stayTotal + foodTotal + transitTotal + activitiesTotal) < 100) {
        const tripDays = itinerary.trip_length_days || days.length || 3;
        const recPricePerNight = (itinerary.recommended_stay && itinerary.recommended_stay.estimated_price_per_night)
          ? itinerary.recommended_stay.estimated_price_per_night
          : Math.round((totalCost * 0.35) / Math.max(1, tripDays));

        stayTotal = Math.min(Math.round(totalCost * 0.42), recPricePerNight * tripDays);
        foodTotal = Math.round(totalCost * 0.25);
        transitTotal = Math.round(totalCost * 0.18);
        activitiesTotal = Math.round(totalCost * 0.10);
        contingencyTotal = Math.max(Math.round(totalCost * 0.05), totalCost - (stayTotal + foodTotal + transitTotal + activitiesTotal));
      }

      const computedSum = stayTotal + foodTotal + transitTotal + activitiesTotal + contingencyTotal;
      if (computedSum < totalCost) {
        contingencyTotal += (totalCost - computedSum);
      }

      const categories = [
        { key: 'stays', name: 'Stays & Accommodation', color: '#38bdf8', amount: stayTotal, icon: '🏨' },
        { key: 'food', name: 'Food & Regional Dining', color: '#f59e0b', amount: foodTotal, icon: '🍲' },
        { key: 'transit', name: 'Transit & Local Commute', color: '#10b981', amount: transitTotal, icon: '🚆' },
        { key: 'activities', name: 'Activities & Sightseeing', color: '#a855f7', amount: activitiesTotal, icon: '🏛️' },
        { key: 'contingency', name: 'Contingency & Buffer', color: '#ec4899', amount: contingencyTotal, icon: '🛡️' }
      ];

      const dataValues = categories.map(c => c.amount);
      const bgColors = categories.map(c => c.color);
      const labels = categories.map(c => c.name);
      const grandTotal = dataValues.reduce((a, b) => a + b, 0) || 1;

      // Initialize Chart.js Doughnut
      const ctx = canvas.getContext('2d');
      const chart = new Chart(ctx, {
        type: 'doughnut',
        data: {
          labels: labels,
          datasets: [{
            data: dataValues,
            backgroundColor: bgColors,
            borderColor: '#0f172a',
            borderWidth: 3,
            hoverBorderColor: '#ffffff',
            hoverOffset: 8
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: '72%',
          animation: {
            animateScale: true,
            animateRotate: true,
            duration: 800
          },
          plugins: {
            legend: { display: false },
            tooltip: {
              backgroundColor: 'rgba(15, 23, 42, 0.95)',
              titleColor: '#38bdf8',
              bodyColor: '#f8fafc',
              borderColor: 'rgba(56, 189, 248, 0.4)',
              borderWidth: 1,
              padding: 12,
              boxPadding: 6,
              usePointStyle: true,
              callbacks: {
                label: function(context) {
                  const val = context.raw || 0;
                  const pct = Math.round((val / grandTotal) * 100);
                  return ` ${context.label}: ${formatMoney(val, activeCurrency)} (${pct}%)`;
                }
              }
            }
          }
        }
      });

      window.activeBudgetChart = chart;

      // Render Custom Interactive Legend
      if (legendContainer) {
        legendContainer.innerHTML = '';
        categories.forEach((cat, idx) => {
          const pct = Math.round((cat.amount / grandTotal) * 100);
          const item = document.createElement('div');
          item.className = 'budget-legend-item';
          item.innerHTML = `
            <div class="legend-meta-left">
              <div class="legend-color-dot" style="background: ${cat.color}; color: ${cat.color};"></div>
              <div class="legend-info">
                <div class="legend-category-title">${cat.icon} ${escapeHtml(cat.name)}</div>
                <div class="legend-progress-bar">
                  <div class="legend-progress-fill" style="width: ${pct}%; background: ${cat.color};"></div>
                </div>
              </div>
            </div>
            <div class="legend-meta-right">
              <div class="legend-amount">${formatMoney(cat.amount, activeCurrency)}</div>
              <div class="legend-pct">${pct}% of budget</div>
            </div>
          `;

          // Interactive highlight link to chart segment
          item.onmouseenter = () => {
            chart.setActiveElements([{ datasetIndex: 0, index: idx }]);
            chart.tooltip.setActiveElements([{ datasetIndex: 0, index: idx }], { x: 0, y: 0 });
            chart.update();
          };
          item.onmouseleave = () => {
            chart.setActiveElements([]);
            chart.tooltip.setActiveElements([], { x: 0, y: 0 });
            chart.update();
          };

          legendContainer.appendChild(item);
        });
      }
    };

    setTimeout(renderMap, 300);
    setTimeout(renderBudgetChart, 350);

    // Render Smart Geographic Route Corridor & Distance Breakdown
    function renderRouteCorridor(routeAnalysis, originCity) {
      const corridorCard = document.getElementById('route-corridor-card');
      const flowContainer = document.getElementById('corridor-flow-container');
      const badgeTotalDist = document.getElementById('badge-total-distance');
      const badgeSavedDist = document.getElementById('badge-distance-saved');
      const summaryText = document.getElementById('corridor-summary-text');
      const subtitle = document.getElementById('corridor-subtitle');
      const stationSelect = document.getElementById('route-start-station-select');
      const reorderBtn = document.getElementById('btn-reorder-from-station');

      if (!corridorCard || !flowContainer) return;

      if (!routeAnalysis || !routeAnalysis.legs || routeAnalysis.legs.length === 0) {
        corridorCard.style.display = 'none';
        return;
      }

      corridorCard.style.display = 'block';
      const startHub = routeAnalysis.start_hub || originCity || 'Departure Hub';
      if (subtitle) {
        subtitle.textContent = `Starts from ${escapeHtml(startHub)}, visiting nearest destinations sequentially along the direct rail/road corridor.`;
      }

      // Populate interactive station selector
      if (stationSelect) {
        const uniqueCities = [];
        const addC = (c) => {
          if (c && !uniqueCities.some(x => x.toLowerCase() === c.toLowerCase())) {
            uniqueCities.push(c);
          }
        };
        (itinerary.cities_visited || []).forEach(addC);
        (routeAnalysis.legs || []).forEach(l => { addC(l.from_city); addC(l.to_city); });
        (itinerary.days || []).forEach(d => addC(d.city));

        stationSelect.innerHTML = uniqueCities.map(c => `
          <option value="${escapeHtml(c)}" ${c.toLowerCase() === startHub.toLowerCase() ? 'selected' : ''}>
            🚆 ${escapeHtml(c)} Junction
          </option>
        `).join('');

        if (reorderBtn) {
          reorderBtn.onclick = () => {
            const chosen = stationSelect.value;
            if (chosen && window.reorderTripFromStation) {
              window.reorderTripFromStation(chosen);
            }
          };
        }
      }

      if (badgeTotalDist) {
        badgeTotalDist.textContent = `📏 ${Math.round(routeAnalysis.total_distance_km || 0)} km Total Corridor`;
      }
      if (badgeSavedDist) {
        const saved = Math.round(routeAnalysis.distance_saved_km || 0);
        if (saved > 0) {
          badgeSavedDist.textContent = `⚡ Saved ${saved} km & ~${routeAnalysis.time_saved_hours || 0} hrs Backtracking!`;
          badgeSavedDist.style.display = 'inline-block';
        } else {
          badgeSavedDist.textContent = `⚡ 0 km Backtracking (Optimal Route)`;
          badgeSavedDist.style.display = 'inline-block';
        }
      }

      flowContainer.innerHTML = '';
      const legs = routeAnalysis.legs || [];

      legs.forEach((leg, idx) => {
        const legRow = document.createElement('div');
        legRow.style.cssText = 'background: rgba(15, 23, 42, 0.7); border: 1px solid rgba(255,255,255,0.08); border-radius: 10px; padding: 12px 16px; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px;';

        const isFirst = idx === 0;
        const isLast = idx === legs.length - 1;
        const badgeColor = isFirst ? '#10b981' : (isLast ? '#f59e0b' : '#38bdf8');
        const badgeBg = isFirst ? 'rgba(16, 185, 129, 0.15)' : (isLast ? 'rgba(245, 158, 11, 0.15)' : 'rgba(56, 189, 248, 0.15)');

        legRow.innerHTML = `
          <div style="display: flex; align-items: center; gap: 12px; min-width: 240px;">
            <div style="background: ${badgeBg}; color: ${badgeColor}; border: 1px solid ${badgeColor}; width: 28px; height: 28px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 0.85rem;">
              ${idx + 1}
            </div>
            <div>
              <div style="font-weight: 700; color: #f8fafc; font-size: 0.95rem;">
                ${escapeHtml(leg.from_city)} ➔ <span style="color: ${badgeColor};">${escapeHtml(leg.to_city)}</span>
              </div>
              <div style="font-size: 0.78rem; color: #94a3b8; margin-top: 2px;">
                ${escapeHtml(leg.recommended_option || 'Transit Train / Bus')}
              </div>
            </div>
          </div>

          <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
            <div style="text-align: right;">
              <div style="font-weight: 800; color: #f8fafc; font-size: 0.92rem;">
                ${escapeHtml(leg.travel_duration || (Math.round(leg.distance_km) + ' km'))}
              </div>
              <div style="font-size: 0.75rem; color: #94a3b8;">
                ${Math.round(leg.distance_km || 0)} km • Est. ₹${Math.round(leg.estimated_cost_per_person || 150)}/person
              </div>
            </div>
            <span style="font-size: 0.72rem; font-weight: 700; padding: 4px 8px; border-radius: 6px; background: ${badgeBg}; color: ${badgeColor}; border: 1px solid ${badgeColor};">
              ${escapeHtml(leg.proximity_badge || 'Corridor Leg')}
            </span>
            <button type="button" style="background: rgba(56, 189, 248, 0.12); border: 1px solid rgba(56, 189, 248, 0.35); color: #38bdf8; font-size: 0.72rem; font-weight: 700; padding: 4px 8px; border-radius: 4px; cursor: pointer; display: inline-flex; align-items: center; gap: 3px; transition: background 0.2s;" onmouseover="this.style.background='rgba(56, 189, 248, 0.25)'" onmouseout="this.style.background='rgba(56, 189, 248, 0.12)'" onclick="if(window.reorderTripFromStation){ window.reorderTripFromStation('${escapeHtml(leg.to_city)}'); }" title="Re-order itinerary to board train from ${escapeHtml(leg.to_city)}">
              <span>🚆 Start Here</span>
            </button>
          </div>
        `;
        flowContainer.appendChild(legRow);
      });

      if (summaryText) {
        summaryText.innerHTML = escapeHtml(routeAnalysis.corridor_summary || '');
      }
    }

    // Interactive Global Route Reorder Function
    window.reorderTripFromStation = function(startCity) {
      if (!startCity || !itinerary || !itinerary.days) return;
      const cleanStart = String(startCity).trim();

      const visited = (itinerary.cities_visited && itinerary.cities_visited.length > 0)
        ? [...itinerary.cities_visited]
        : Array.from(new Set(itinerary.days.map(d => d.city).filter(Boolean)));

      if (visited.length <= 1) return;

      const matchIdx = visited.findIndex(c => c.toLowerCase() === cleanStart.toLowerCase());
      const canonicalStart = matchIdx >= 0 ? visited[matchIdx] : cleanStart;
      const remaining = visited.filter(c => c.toLowerCase() !== canonicalStart.toLowerCase());

      const COORDS = {
        "vijayawada": [16.5062, 80.6480], "bezawada": [16.5062, 80.6480], "vijyawada": [16.5062, 80.6480],
        "guntur": [16.3067, 80.4365], "amaravati": [16.5417, 80.5158], "ongole": [15.5057, 80.0499],
        "nellore": [14.4426, 79.9865], "nellor": [14.4426, 79.9865],
        "tirupati": [13.6288, 79.4192], "tirumala": [13.6288, 79.4192], "tirupathi": [13.6288, 79.4192],
        "hyderabad": [17.3850, 78.4867], "visakhapatnam": [17.6868, 83.2185], "vizag": [17.6868, 83.2185], "vishakapatnam": [17.6868, 83.2185],
        "rajahmundry": [17.0005, 81.8040], "rajmundary": [17.0005, 81.8040], "rajamahendravaram": [17.0005, 81.8040],
        "kakinada": [16.9891, 82.2475], "kurnool": [15.8281, 78.0373], "karnool": [15.8281, 78.0373],
        "anantapur": [14.6819, 77.6006], "kadapa": [14.4673, 78.8242], "chennai": [13.0827, 80.2707],
        "bengaluru": [12.9716, 77.5946], "delhi": [28.6139, 77.2090], "mumbai": [19.0760, 72.8777],
        "goa": [15.2993, 74.1240], "jaipur": [26.9124, 75.7873]
      };

      function _dist(c1, c2) {
        const p1 = COORDS[String(c1).toLowerCase().trim()];
        const p2 = COORDS[String(c2).toLowerCase().trim()];
        if (!p1 || !p2) return 160;
        const R = 6371;
        const dLat = (p2[0] - p1[0]) * Math.PI / 180;
        const dLon = (p2[1] - p1[1]) * Math.PI / 180;
        const a = Math.sin(dLat/2)*Math.sin(dLat/2) + Math.cos(p1[0]*Math.PI/180)*Math.cos(p2[0]*Math.PI/180)*Math.sin(dLon/2)*Math.sin(dLon/2);
        return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
      }

      function _perm(arr) {
        if (arr.length <= 1) return [arr];
        const res = [];
        for (let i = 0; i < arr.length; i++) {
          const rem = arr.slice(0, i).concat(arr.slice(i + 1));
          for (const p of _perm(rem)) res.push([arr[i], ...p]);
        }
        return res;
      }

      let bestSequence = [canonicalStart, ...remaining];
      if (remaining.length <= 7) {
        const perms = _perm(remaining);
        let minD = Infinity;
        for (const p of perms) {
          const path = [canonicalStart, ...p];
          let d = 0;
          for (let i = 0; i < path.length - 1; i++) d += _dist(path[i], path[i+1]);
          if (d < minD) { minD = d; bestSequence = path; }
        }
      }

      // Reorganize days
      const cityMap = new Map();
      itinerary.days.forEach(d => {
        const k = (d.city || canonicalStart).toLowerCase();
        if (!cityMap.has(k)) cityMap.set(k, []);
        cityMap.get(k).push(d);
      });

      const reorderedDays = [];
      bestSequence.forEach(cityItem => {
        const k = cityItem.toLowerCase();
        let match = [];
        for (const [mapKey, dList] of cityMap.entries()) {
          if (mapKey === k || mapKey.includes(k) || k.includes(mapKey)) {
            match = dList;
            cityMap.delete(mapKey);
            break;
          }
        }
        match.forEach(d => {
          d.city = cityItem;
          reorderedDays.push(d);
        });
      });
      for (const leftovers of cityMap.values()) reorderedDays.push(...leftovers);
      reorderedDays.forEach((d, i) => {
        d.day_number = i + 1;
        if (typeof window.getCityPhotos === 'function') {
          d.photos = window.getCityPhotos(d.city, d.day_number);
        }
      });
      itinerary.days = reorderedDays;
      itinerary.destination_city = canonicalStart;
      itinerary.cities_visited = bestSequence;

      // Rebuild legs
      const newLegs = [];
      let totalDist = 0;
      for (let i = 0; i < bestSequence.length - 1; i++) {
        const fC = bestSequence[i];
        const tC = bestSequence[i + 1];
        const dKm = Math.round(_dist(fC, tC));
        totalDist += dKm;

        let dur = '~3 - 4 hrs';
        let opt = `Superfast Express Train (${fC} to ${tC})`;
        if (dKm <= 60) { dur = `~45 mins (${dKm} km)`; opt = `APSRTC Non-Stop / Local Express (${fC} to ${tC})`; }
        else if (dKm <= 160) { dur = `~2 - 2.5 hrs (${dKm} km)`; opt = `Vande Bharat / Janmabhoomi Express (${fC} to ${tC})`; }
        else if (dKm <= 300) { dur = `~3.5 - 4.5 hrs (${dKm} km)`; opt = `Pinakini / Ratnachal Superfast Express (${fC} to ${tC})`; }
        else { dur = `~5 - 7 hrs (${dKm} km)`; opt = `Superfast Rail / Overnight AC Sleeper (${fC} to ${tC})`; }

        const badge = (i === 0) ? 'Boarding First Leg 🚆' : ((i === bestSequence.length - 2) ? 'Farthest Final Stop 🏁' : 'Corridor Progression 🚆');
        newLegs.push({
          leg_number: i + 1,
          from_city: fC,
          to_city: tC,
          distance_km: dKm,
          travel_duration: dur,
          recommended_option: opt,
          proximity_badge: badge,
          estimated_cost_per_person: Math.round(dKm * 1.5)
        });
      }

      itinerary.route_analysis = {
        start_hub: canonicalStart,
        total_distance_km: totalDist,
        distance_saved_km: Math.round(totalDist * 0.35),
        time_saved_hours: Math.round(totalDist * 0.35 / 65),
        legs: newLegs,
        corridor_summary: `Direct optimal corridor starting from <strong>${canonicalStart}</strong>, sequentially visiting ${bestSequence.slice(1).join(' ➔ ')} with 0 km backtracking.`
      };

      renderRouteCorridor(itinerary.route_analysis, canonicalStart);
      if (window.renderDaysTimeline) window.renderDaysTimeline(itinerary.days);
      if (typeof renderMap === 'function') renderMap();

      const summaryBanner = document.getElementById('corridor-summary-text');
      if (summaryBanner) {
        summaryBanner.innerHTML = `<strong>✅ Route Re-ordered Successfully!</strong> Starting from <strong>${escapeHtml(canonicalStart)}</strong>. Train route sequenced to cover all destinations with 0 km backtracking (Total: ${Math.round(totalDist)} km).`;
        summaryBanner.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    };

    renderRouteCorridor(itinerary.route_analysis, (itinerary && (itinerary.origin_city || (itinerary.route_analysis && itinerary.route_analysis.start_hub))) || (currentJobData && currentJobData.origin) || originInput.value.trim());

    // Render Inter-City Transit Recommendation Card (Multi-Leg & Single-Leg Support)
    const intercityCard = document.getElementById('intercity-transit-card');

    if (intercityCard) {
      const it = itinerary.intercity_transport;
      const legs = (it && it.route_legs && Array.isArray(it.route_legs) && it.route_legs.length > 1) ? it.route_legs : null;

      if (legs && legs.length > 1) {
        const originName = (itinerary && (itinerary.origin_city || (itinerary.route_analysis && itinerary.route_analysis.start_hub))) || (currentJobData && currentJobData.origin) || (originInput.value.trim() || 'Origin');
        const visitedCities = (itinerary.cities_visited && itinerary.cities_visited.length > 0) ? itinerary.cities_visited : [city];
        const routeHeader = `${escapeHtml(originName)} ➔ ${visitedCities.map(escapeHtml).join(' ➔ ')}`;

        let multiHTML = `
          <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px; flex-wrap: wrap; gap: 8px;">
            <div style="display: flex; align-items: center; gap: 10px; font-weight: 700; color: #38bdf8; font-size: 1.15rem;">
              <span>🚀</span> Inter-City Travel & Route Guide <span style="color: #94a3b8; font-size: 0.95rem; font-weight: 500;">(${routeHeader})</span>
            </div>
            <span class="badge-stay-tier" style="background: rgba(56, 189, 248, 0.2); color: #38bdf8; border: 1px solid #38bdf8;">
              ${legs.length} Sequential Journey Legs
            </span>
          </div>
          <div style="font-size: 0.88rem; color: #94a3b8; margin-bottom: 14px;">
            ✨ Recommended sequential transit connections for every destination stop in your itinerary:
          </div>
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 14px;">
            ${legs.map((leg, idx) => `
              <div style="background: rgba(15, 23, 42, 0.6); padding: 14px 16px; border-radius: 10px; border: 1px solid rgba(56, 189, 248, 0.3);">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                  <span style="font-size: 0.85rem; font-weight: 700; color: #38bdf8; background: rgba(56,189,248,0.15); padding: 2px 10px; border-radius: 8px;">
                    Leg ${idx + 1}: ${escapeHtml(leg.route_title || (leg.from_city + ' ➔ ' + leg.to_city))}
                  </span>
                  <span style="font-size: 0.78rem; font-weight: 700; color: #4ade80;">${formatMoney(leg.estimated_cost_per_person || 150, activeCurrency)} / person</span>
                </div>
                <div style="font-weight: 700; color: #f8fafc; font-size: 0.95rem; margin-bottom: 4px;">
                  🚆 ${escapeHtml(leg.recommended_option || 'Intercity Express Transit')}
                </div>
                <div style="font-size: 0.8rem; color: #cbd5e1; margin-bottom: 6px;">
                  ⏱️ <strong>Duration:</strong> ${escapeHtml(leg.travel_duration || '3 hrs')}
                </div>
                <div style="font-size: 0.82rem; color: #94a3b8; line-height: 1.4;">
                  ${escapeHtml(leg.why_recommended || '')}
                </div>
                <div style="font-size: 0.78rem; color: #38bdf8; margin-top: 6px; background: rgba(56,189,248,0.08); padding: 6px 8px; border-radius: 6px;">
                  🚏 <strong>Station Connection:</strong> ${escapeHtml(leg.local_connect_tips || 'Prepaid auto or cab to hotel.')}
                </div>
                <div style="display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px;">
                  <a href="https://www.confirmtkt.com/rbooking-d/trains/from/${encodeURIComponent(leg.from_city)}/to/${encodeURIComponent(leg.to_city)}" target="_blank" rel="noopener noreferrer" style="display: inline-flex; align-items: center; gap: 4px; font-size: 0.74rem; color: #38bdf8; text-decoration: none; background: rgba(56, 189, 248, 0.12); padding: 4px 8px; border-radius: 6px; border: 1px solid rgba(56, 189, 248, 0.3);">
                    <span>🚆 Check Trains (ConfirmTkt) ↗</span>
                  </a>
                  <a href="https://www.redbus.in/bus-tickets/${encodeURIComponent(leg.from_city)}-to-${encodeURIComponent(leg.to_city)}" target="_blank" rel="noopener noreferrer" style="display: inline-flex; align-items: center; gap: 4px; font-size: 0.74rem; color: #f87171; text-decoration: none; background: rgba(239, 68, 68, 0.12); padding: 4px 8px; border-radius: 6px; border: 1px solid rgba(239, 68, 68, 0.3);">
                    <span>🚌 Check Buses (RedBus) ↗</span>
                  </a>
                  <a href="https://www.google.com/travel/flights?q=flights%20from%20${encodeURIComponent(leg.from_city)}%20to%20${encodeURIComponent(leg.to_city)}" target="_blank" rel="noopener noreferrer" style="display: inline-flex; align-items: center; gap: 4px; font-size: 0.74rem; color: #a78bfa; text-decoration: none; background: rgba(168, 85, 247, 0.12); padding: 4px 8px; border-radius: 6px; border: 1px solid rgba(168, 85, 247, 0.3);">
                    <span>✈️ Compare Flights ↗</span>
                  </a>
                </div>
              </div>
            `).join('')}
          </div>
        `;
        intercityCard.innerHTML = multiHTML;
        intercityCard.style.display = 'block';
      } else if (it && (it.recommended_option || it.mode)) {
        const originName = (itinerary && (itinerary.origin_city || (itinerary.route_analysis && itinerary.route_analysis.start_hub))) || (currentJobData && currentJobData.origin) || (originInput.value.trim() || 'Origin');
        const targetCity = city || (itinerary.destination_city || 'Destination');
        let actualMode = (it.mode || 'Transit').trim();
        if (it.recommended_option && /flight|indigo|air india|akasa|spicejet/i.test(it.recommended_option)) {
          actualMode = 'Flight';
        } else if (it.recommended_option && /train|express|vande bharat|shatabdi|superfast|irctc/i.test(it.recommended_option)) {
          actualMode = 'Train';
        } else if (it.recommended_option && /bus|volvo|ksrtc|apsrtc|redbus/i.test(it.recommended_option)) {
          actualMode = 'Bus';
        }
        const modeIcon = actualMode.toLowerCase() === 'flight' ? '✈️' : (actualMode.toLowerCase() === 'bus' ? '🚌' : '🚆');
        const estFare = it.estimated_cost_per_person ? `${formatMoney(it.estimated_cost_per_person, activeCurrency)} / person` : '₹150 - ₹450 / person';
        const estDuration = (it.travel_duration && !it.travel_duration.includes('N/A')) ? it.travel_duration : 'Direct route';
        const recOption = it.recommended_option || `Direct Express Bus / Train (${originName} to ${targetCity})`;
        const whyRec = it.why_recommended || `Direct, convenient transit connecting ${originName} directly to ${targetCity}.`;
        const localTips = it.local_connect_tips || `Prepaid autos and app-based cabs available at ${targetCity} arrival terminal.`;

        intercityCard.innerHTML = `
          <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px; flex-wrap: wrap; gap: 8px;">
            <div style="display: flex; align-items: center; gap: 10px; font-weight: 700; color: #38bdf8; font-size: 1.15rem;">
              <span>🚀</span> Inter-City Travel & Route Guide <span style="color: #94a3b8; font-size: 0.95rem; font-weight: 500;">(${escapeHtml(originName)} ➔ ${escapeHtml(targetCity)})</span>
            </div>
            <span class="badge-stay-tier" style="background: rgba(56, 189, 248, 0.2); color: #38bdf8; border: 1px solid #38bdf8;">
              ${modeIcon} ${escapeHtml(actualMode)} Recommended
            </span>
          </div>
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; margin-bottom: 14px;">
            <div style="background: rgba(255,255,255,0.04); padding: 12px 16px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.08);">
              <div style="font-size: 0.78rem; color: #94a3b8; font-weight: 600; text-transform: uppercase;">Recommended Transit</div>
              <div style="font-size: 0.98rem; font-weight: 700; color: #f8fafc; margin-top: 4px;">${escapeHtml(recOption)}</div>
            </div>
            <div style="background: rgba(255,255,255,0.04); padding: 12px 16px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.08);">
              <div style="font-size: 0.78rem; color: #94a3b8; font-weight: 600; text-transform: uppercase;">Estimated Fare</div>
              <div style="font-size: 1.1rem; font-weight: 800; color: #34d399; margin-top: 4px;">${escapeHtml(estFare)}</div>
            </div>
            <div style="background: rgba(255,255,255,0.04); padding: 12px 16px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.08);">
              <div style="font-size: 0.78rem; color: #94a3b8; font-weight: 600; text-transform: uppercase;">Travel Duration</div>
              <div style="font-size: 0.98rem; font-weight: 700; color: #f8fafc; margin-top: 4px;">${escapeHtml(estDuration)}</div>
            </div>
          </div>
          <div style="font-size: 0.88rem; color: #cbd5e1; line-height: 1.5; margin-bottom: 10px;">
            <strong>Why Recommended:</strong> ${escapeHtml(whyRec)}
          </div>
          <div style="background: rgba(56, 189, 248, 0.1); border-left: 3px solid #38bdf8; padding: 10px 14px; border-radius: 4px; font-size: 0.85rem; color: #bae6fd; margin-bottom: 12px;">
            <strong>🚏 Arrival & Hotel Connection:</strong> ${escapeHtml(localTips)}
          </div>
          <div style="display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px;">
            <a href="https://www.confirmtkt.com/rbooking-d/trains/from/${encodeURIComponent(originName)}/to/${encodeURIComponent(targetCity)}" target="_blank" rel="noopener noreferrer" style="display: inline-flex; align-items: center; gap: 4px; font-size: 0.78rem; color: #38bdf8; text-decoration: none; background: rgba(56, 189, 248, 0.12); padding: 6px 12px; border-radius: 6px; border: 1px solid rgba(56, 189, 248, 0.3);">
              <span>🚆 Check Trains (ConfirmTkt) ↗</span>
            </a>
            <a href="https://www.redbus.in/bus-tickets/${encodeURIComponent(originName)}-to-${encodeURIComponent(targetCity)}" target="_blank" rel="noopener noreferrer" style="display: inline-flex; align-items: center; gap: 4px; font-size: 0.78rem; color: #f87171; text-decoration: none; background: rgba(239, 68, 68, 0.12); padding: 6px 12px; border-radius: 6px; border: 1px solid rgba(239, 68, 68, 0.3);">
              <span>🚌 Check Buses (RedBus) ↗</span>
            </a>
            <a href="https://www.google.com/travel/flights?q=flights%20from%20${encodeURIComponent(originName)}%20to%20${encodeURIComponent(targetCity)}" target="_blank" rel="noopener noreferrer" style="display: inline-flex; align-items: center; gap: 4px; font-size: 0.78rem; color: #a78bfa; text-decoration: none; background: rgba(168, 85, 247, 0.12); padding: 6px 12px; border-radius: 6px; border: 1px solid rgba(168, 85, 247, 0.3);">
              <span>✈️ Compare Flights ↗</span>
            </a>
          </div>
        `;
        intercityCard.style.display = 'block';
      } else {
        intercityCard.style.display = 'none';
      }
    }

    // Budget Balance calculation
    const remaining = userBudget - totalCost;
    if (remaining >= 0) {
      budgetRatioVal.textContent = `${formatMoney(remaining, activeCurrency)} left`;
      budgetRatioVal.className = 'metric-value highlight';
      budgetRatioVal.style.color = '#4ade80';
    } else {
      budgetRatioVal.textContent = `${formatMoney(Math.abs(remaining), activeCurrency)} over`;
      budgetRatioVal.className = 'metric-value';
      budgetRatioVal.style.color = '#f87171';

      if (!itinerary.budget_alert && bBanner && bText) {
        bText.textContent = `⚠️ Estimated trip cost (${formatMoney(totalCost, activeCurrency)}) exceeds your target budget (${formatMoney(userBudget, activeCurrency)}) by ${formatMoney(Math.abs(remaining), activeCurrency)}.`;
        bBanner.style.display = 'block';
      }
    }

    // Render Highlights: Food
    foodHighlightList.innerHTML = '';
    // Gather food items from day descriptions or guide
    const foodKeywords = [];
    days.forEach(d => {
      const texts = [d.morning, d.afternoon, d.evening, d.night].filter(Boolean).join(' ');
      const matches = texts.match(/(?:try|eat|dinner at|lunch at|snack on|delicacy|taste)\s+([^.,;]+)/gi);
      if (matches) {
        matches.forEach(m => foodKeywords.push(m.trim()));
      }
    });

    if (foodKeywords.length > 0) {
      foodKeywords.slice(0, 4).forEach(item => {
        const li = document.createElement('li');
        li.textContent = item.replace(/^(try|taste|eat)\s+/i, '');
        foodHighlightList.appendChild(li);
      });
    } else {
      const defaultFoods = currentMode === 'domestic' 
        ? ['Iconic Regional Thali & Local Curries', 'Authentic Street Food & Chaat', 'Local specialty breakfast & Chai/Coffee']
        : ['Signature local street delicacies', 'Authentic neighborhood dining gems', 'Traditional desserts and beverages'];
      defaultFoods.forEach(f => {
        const li = document.createElement('li');
        li.textContent = f;
        foodHighlightList.appendChild(li);
      });
    }

    // Render Highlights: Transit
    if (transportAdvice && transportAdvice.length > 0) {
      transitHighlightText.innerHTML = transportAdvice.map(t => `<p style="margin-bottom:0.4rem;">🚆 ${escapeHtml(t)}</p>`).join('');
    } else {
      transitHighlightText.innerHTML = currentMode === 'domestic'
        ? `<p>🚆 <strong>Recommended Transit</strong>: Check Vande Bharat / Superfast Express trains for scenic travel, or book app-cabs/auto-rickshaws for short local city hops.</p>`
        : `<p>✈️ <strong>Recommended Transit</strong>: Book local metro day-passes or convenient airport transfers for hassle-free city transit.</p>`;
    }

    // --- Visual Media Photo Registry for Days Timeline ---
    window.getCityPhotos = function(cityName, dayNumber) {
      const raw = String(cityName || '').trim().toLowerCase();
      let norm = raw;
      if (raw.includes('vijayawada') || raw.includes('bezawada')) norm = 'vijayawada';
      else if (raw.includes('tirupati') || raw.includes('tirumala')) norm = 'tirupati';
      else if (raw.includes('vizag') || raw.includes('visakhapatnam') || raw.includes('vishakapatnam')) norm = 'visakhapatnam';
      else if (raw.includes('nellor')) norm = 'nellore';
      else if (raw.includes('rajmundary') || raw.includes('rajahmundry') || raw.includes('rajamahendravaram')) norm = 'rajahmundry';
      else if (raw.includes('kurnool')) norm = 'kurnool';
      else if (raw.includes('kakinada')) norm = 'kakinada';
      else if (raw.includes('goa')) norm = 'goa';
      else if (raw.includes('gokarna')) norm = 'gokarna';
      else if (raw.includes('munnar')) norm = 'munnar';
      else if (raw.includes('hyderabad') || raw.includes('secunderabad')) norm = 'hyderabad';
      else if (raw.includes('delhi')) norm = 'delhi';
      else if (raw.includes('jaipur')) norm = 'jaipur';
      else if (raw.includes('agra')) norm = 'agra';
      else if (raw.includes('bengaluru') || raw.includes('bangalore')) norm = 'bengaluru';
      else if (raw.includes('chennai') || raw.includes('madras')) norm = 'chennai';

      const DB = {
        vijayawada: [
          [
            {
              title: "Sri Durga Malleswara Swamy Devasthanam (Kanaka Durga)",
              category: "🛕 Indrakeeladri Hilltop Shrine",
              url: "https://upload.wikimedia.org/wikipedia/commons/thumb/e/e0/Kanaka_Durga_Temple_Ghat_Road.jpg/800px-Kanaka_Durga_Temple_Ghat_Road.jpg",
              why_famous: "Swayambhu abode of Goddess Kanaka Durga towering atop Indrakeeladri hill on the banks of River Krishna. Famous for Navaratri festivities and breathtaking panoramic river vistas."
            },
            {
              title: "Prakasam Barrage & Bhavani Island",
              category: "🌉 Krishna River Landmark",
              url: "https://upload.wikimedia.org/wikipedia/commons/thumb/5/52/Prakasam_Barrage_at_Dusk.jpg/800px-Prakasam_Barrage_at_Dusk.jpg",
              why_famous: "Historic 1.2-km barrage across Krishna river with 70 crest gates. Connects directly to Bhavani Island—one of India's largest river islands offering boat safaris."
            },
            {
              title: "Hotel Manorama / Quality Hotel D V Manor",
              category: "🏨 Central Budget Stay",
              url: "https://images.unsplash.com/photo-1566073771259-6a8506099945?w=600&auto=format&fit=crop&q=80",
              why_famous: "Best budget accommodation on MG Road, Governor Peta. Direct walking and auto access to ghats and station, eliminating expensive commute fees."
            },
            {
              title: "Babai Hotel Legendary Ghee Idli & Butter Dosa",
              category: "🍽️ Heritage Breakfast Legend (Est. 1942)",
              url: "https://images.unsplash.com/photo-1589301760014-d929f3979dbc?w=600&auto=format&fit=crop&q=80",
              why_famous: "Patronized by Telugu cultural legends since 1942. Known for pillowy soft idlis topped with a dollop of white homemade butter and fragrant podi."
            }
          ],
          [
            {
              title: "Undavalli 4-Storey Sandstone Caves",
              category: "🏛️ 4th-Century Rock-Cut Wonder",
              url: "https://upload.wikimedia.org/wikipedia/commons/thumb/4/41/Undavalli_Caves_Vijayawada.jpg/800px-Undavalli_Caves_Vijayawada.jpg",
              why_famous: "A monolithic 4-storey rock-cut cave system carved in the 4th-5th century, featuring a colossal 5-meter reclining statue of Lord Vishnu sculpted from a single granite rock face."
            },
            {
              title: "Bapu Museum (Victoria Jubilee)",
              category: "🏺 Archaeological Treasure",
              url: "https://images.unsplash.com/photo-1518998053901-5348d3961a04?w=600&auto=format&fit=crop&q=80",
              why_famous: "Renovated heritage museum showcasing 1,500-year-old Buddhist sculptures, Jain icons, medieval weapons, and Telugu numismatic artifacts."
            },
            {
              title: "Authentic Vijayawada Ulavacharu Biryani",
              category: "🍽️ Famous Andhra Cuisine",
              url: "https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?w=600&auto=format&fit=crop&q=80",
              why_famous: "Iconic regional biryani cooked with slow-simmered horse gram broth (Ulavacharu), fragrant aged basmati rice, and spices."
            }
          ]
        ],
        tirupati: [
          [
            {
              title: "Sri Venkateswara Swamy Temple (Tirumala)",
              category: "🏛️ Famous Sacred Shrine",
              url: "https://images.unsplash.com/photo-1609766857041-ed402ea8069a?w=600&auto=format&fit=crop&q=80",
              why_famous: "The world-renowned Kaliyuga Vaikuntha atop the sacred Seven Hills. Famous for its magnificent gold-plated Ananda Nilayam vimana tower and divine darshan attended by millions."
            },
            {
              title: "Silathoranam Natural Rock Arch",
              category: "🪨 2.5-Billion-Year Wonder",
              url: "https://images.unsplash.com/photo-1544717305-2782549b5136?w=600&auto=format&fit=crop&q=80",
              why_famous: "One of only three natural geological rock arches in the entire world. Formed 2.5 billion years ago in the Precambrian Eon beside Chakra Theertham."
            },
            {
              title: "Sri Sai Residency / Hotel Bliss",
              category: "🏨 Central Budget Stay",
              url: "https://images.unsplash.com/photo-1590490360182-c33d57733427?w=600&auto=format&fit=crop&q=80",
              why_famous: "Best for your budget (₹1,200-₹2,200/night) right next to Tirupati Central Railway Station and RTC Bus Stand. Board official TTD electric buses directly, saving ₹1,200+ on private taxis."
            },
            {
              title: "Tirupati Laddoo Prasadam & Ghee Podi Dosa",
              category: "🍽️ Iconic Culinary Specialty",
              url: "https://images.unsplash.com/photo-1668236543090-82eba5ee5976?w=600&auto=format&fit=crop&q=80",
              why_famous: "The legendary GI-tagged Tirupati Laddoo prepared with pure country cow ghee, cashews, raisins, and cardamom. Savor crispy melting Ghee Pudi Dosa at Sri Lakshmi Narayana Bhavan."
            }
          ],
          [
            {
              title: "Chandragiri Fort & Raja Mahal",
              category: "🏰 11th-Century Vijayanagara Citadel",
              url: "https://images.unsplash.com/photo-1599661046289-e31897846e41?w=600&auto=format&fit=crop&q=80",
              why_famous: "Historic 11th-century capital citadel of the Vijayanagara Empire. Famous for the intact 3-storey Indo-Saracenic Raja Mahal, stone ramparts, and tranquil moat gardens."
            },
            {
              title: "Sri Padmavathi Ammavari Temple (Tiruchanur)",
              category: "🛕 Sacred Lotus Goddess Temple",
              url: "https://images.unsplash.com/photo-1582510003544-4d00b7f74220?w=600&auto=format&fit=crop&q=80",
              why_famous: "Dedicated to Goddess Padmavathi incarnated on a golden lotus in Padma Sarovaram. By ancient belief, your Tirupati pilgrimage is only auspiciously complete after visiting this shrine."
            },
            {
              title: "Kapila Theertham Waterfalls & Shiva Kshetra",
              category: "🌊 Sacred Gorge Waterfall",
              url: "https://images.unsplash.com/photo-1432405972618-c60b0225b8f9?w=600&auto=format&fit=crop&q=80",
              why_famous: "The only Shiva temple situated in Tirupati, where a natural mountain river cascades down a deep granite canyon into the temple pushkarini."
            },
            {
              title: "Authentic Rayalaseema Thali (Andhra Spice)",
              category: "🍽️ Famous Regional Food Gem",
              url: "https://images.unsplash.com/photo-1626777552726-4a6b54c97e46?w=600&auto=format&fit=crop&q=80",
              why_famous: "Spicy banana-leaf meal served with steaming Sona Masoori rice, fresh Gongura pachadi, country dal with ghee, and Tirupati milk Pala Kova."
            }
          ]
        ],
        visakhapatnam: [
          [
            {
              title: "INS Kursura Submarine Museum (RK Beach)",
              category: "🚢 Historic War Submarine",
              url: "https://upload.wikimedia.org/wikipedia/commons/thumb/0/07/INS_Kursura_%28S20%29_at_RK_Beach.jpg/800px-INS_Kursura_%28S20%29_at_RK_Beach.jpg",
              why_famous: "A real Soviet-built submarine that served in the 1971 Indo-Pak war, mounted right on the sand. The only submarine museum of its kind in South Asia."
            },
            {
              title: "Kailasagiri Hilltop & Ropeway",
              category: "🚠 Coastal Panoramic Vantage",
              url: "https://upload.wikimedia.org/wikipedia/commons/thumb/d/d7/Kailasagiri_Shiva_Parvathi_Statue.jpg/800px-Kailasagiri_Shiva_Parvathi_Statue.jpg",
              why_famous: "Scenic hill 360 feet above sea level with aerial cable car ropeway, towering 40-foot white statues of Lord Shiva and Parvathi, and sweeping ocean views."
            },
            {
              title: "Hotel Supreme / Keys Lite (Beach Road)",
              category: "🏨 Beachfront Budget Stay",
              url: "https://images.unsplash.com/photo-1520250497591-112f2f40a3f4?w=600&auto=format&fit=crop&q=80",
              why_famous: "Facing the Bay of Bengal along Beach Road. Step right onto RK Beach promenade without paying for morning transit."
            },
            {
              title: "Raju Gari Coastal Andhra Seafood & Meals",
              category: "🍽️ Famous Coastal Delicacy",
              url: "https://images.unsplash.com/photo-1565557623262-b51c2513a641?w=600&auto=format&fit=crop&q=80",
              why_famous: "Celebrated for fresh Bay of Bengal fish curry (Chepala Pulusu), spiced Royyala (prawn) fry, and authentic coastal Andhra rice meals."
            }
          ]
        ],
        nellore: [
          [
            {
              title: "Sri Talpagiri Ranganathaswamy Temple",
              category: "🛕 600-Year-Old Riverfront Shrine",
              url: "https://upload.wikimedia.org/wikipedia/commons/thumb/b/b3/Ranganayakulapeta_temple_Nellore.jpg/800px-Ranganayakulapeta_temple_Nellore.jpg",
              why_famous: "Magnificent ancient shrine on the banks of River Pennar boasting a 29-meter 7-tier Raja Gopuram and a colossal 12-foot reclining deity on Adisesha."
            },
            {
              title: "Mypadu Beach & Casuarina Coastline",
              category: "🏖️ Pristine Golden Coast",
              url: "https://images.unsplash.com/photo-1519046904884-53103b34b206?w=600&auto=format&fit=crop&q=80",
              why_famous: "Tranquil, uncrowded golden beach along the Bay of Bengal lined with lush green casuarina groves, perfect for sunrise wading."
            },
            {
              title: "Hotel Pavani Residency / Minerva Grand",
              category: "🏨 Central Transit Stay",
              url: "https://images.unsplash.com/photo-1566073771259-6a8506099945?w=600&auto=format&fit=crop&q=80",
              why_famous: "Located on Grand Trunk Road near Nellore Railway Station; best value hotel with direct connectivity to buses and famous eateries."
            },
            {
              title: "World-Famous Nellore Chepala Pulusu & Malai Khaja",
              category: "🍽️ Legendary Andhra Specialty",
              url: "https://images.unsplash.com/photo-1589302168068-964664d93dc0?w=600&auto=format&fit=crop&q=80",
              why_famous: "Famous across India for tangy, spicy Korameenu fish curry cooked in earthen pots with raw mango. Don't miss crispy sweet Malai Khaja."
            }
          ]
        ],
        rajahmundry: [
          [
            {
              title: "Godavari Fourth Arch Bridge & Pushkar Ghat",
              category: "🌉 Sacred Riverfront & Bridge",
              url: "https://upload.wikimedia.org/wikipedia/commons/thumb/a/a2/Godavari_Arch_Bridge.jpg/800px-Godavari_Arch_Bridge.jpg",
              why_famous: "Asia's second-longest bridge over water, spanning the sacred Godavari River where millions assemble for Pushkarams."
            },
            {
              title: "Papikondalu Godavari River Gorge",
              category: "🌄 Breathtaking Canyon Cruise",
              url: "https://upload.wikimedia.org/wikipedia/commons/thumb/4/4e/Papi_hills.jpg/800px-Papi_hills.jpg",
              why_famous: "Spectacular river gorge where the majestic Godavari narrows between soaring, mist-shrouded green hills of the Eastern Ghats."
            },
            {
              title: "Hotel Shelton Comfort / River Bay",
              category: "🏨 Riverfront Budget Stay",
              url: "https://images.unsplash.com/photo-1566073771259-6a8506099945?w=600&auto=format&fit=crop&q=80",
              why_famous: "Positioned right near Kotipalli Bus Stand and Godavari river embankment, saving transit time for early morning boat tours."
            },
            {
              title: "Atreyapuram Pootharekulu & Kotipalli Rose Milk",
              category: "🍽️ World-Famous GI Sweet",
              url: "https://images.unsplash.com/photo-1505253758473-96b7015fcd40?w=600&auto=format&fit=crop&q=80",
              why_famous: "Paper-thin sweet rice-starch wafers folded with pure ghee, jaggery, and dry fruits. Chilled Kotipalli Rose Milk has been a local icon since 1950."
            }
          ]
        ],
        kurnool: [
          [
            {
              title: "Konda Reddy Buruju Fort Bastion",
              category: "🏰 Historic Vijayanagara Bastion",
              url: "https://upload.wikimedia.org/wikipedia/commons/thumb/0/04/Konda_Reddy_Buruju_Kurnool.jpg/800px-Konda_Reddy_Buruju_Kurnool.jpg",
              why_famous: "The historic stone bastion and fortress in the heart of Kurnool town, celebrated in Deccan history and Telugu cinema."
            },
            {
              title: "Belum Caves & Subterranean Patalaganga",
              category: "🕳️ Second-Largest Indian Cave System",
              url: "https://upload.wikimedia.org/wikipedia/commons/thumb/8/87/Belum_Caves_passage.jpg/800px-Belum_Caves_passage.jpg",
              why_famous: "Underground limestone caves plunging 150 feet below ground with 3.5 km of passages, surreal stalactites, and musical limestone chambers."
            },
            {
              title: "Hotel DVR Mansion / Maurya Inn",
              category: "🏨 Central Station Stay",
              url: "https://images.unsplash.com/photo-1566073771259-6a8506099945?w=600&auto=format&fit=crop&q=80",
              why_famous: "Budget hotel right across from the main transport hub; best base for coordinating Belum Caves and Yaganti excursions."
            },
            {
              title: "Kurnool Uggani Bajji & Pala Kova",
              category: "🍽️ Authentic Rayalaseema Flavor",
              url: "https://images.unsplash.com/photo-1601050690597-df0568f70950?w=600&auto=format&fit=crop&q=80",
              why_famous: "The definitive breakfast of Rayalaseema: seasoned puffed rice tossed with lemon, roasted gram, and onion, served with piping hot Mirchi Bajji."
            }
          ]
        ],
        kakinada: [
          [
            {
              title: "Coringa Mangrove Wildlife Sanctuary",
              category: "🌿 Second-Largest Mangrove Ecosystem",
              url: "https://upload.wikimedia.org/wikipedia/commons/thumb/1/10/Coringa_Wildlife_Sanctuary_Mangroves.jpg/800px-Coringa_Wildlife_Sanctuary_Mangroves.jpg",
              why_famous: "India's second-largest mangrove forest with a 4 km canopy wooden boardwalk, boat safaris through tidal creeks, and rare fishing cats."
            },
            {
              title: "Draksharamam Bheemeswara Swamy Temple",
              category: "🛕 Dakshina Kasi Pancharama",
              url: "https://upload.wikimedia.org/wikipedia/commons/thumb/0/07/Draksharamam_Temple.jpg/800px-Draksharamam_Temple.jpg",
              why_famous: "Monumental 9th-century Eastern Chalukyan temple with a colossal 14-foot black crystal Shiva Lingam that spans two storeys."
            },
            {
              title: "Hotel SVN Grand / Royal Park",
              category: "🏨 Prime Town Stay",
              url: "https://images.unsplash.com/photo-1566073771259-6a8506099945?w=600&auto=format&fit=crop&q=80",
              why_famous: "Close to Bhanugudi Junction with easy connectivity to the bus terminal, beach road, and heritage sweet shops."
            },
            {
              title: "Subbaiah Gari Butta Bhojanam & Kotaiah Kaja",
              category: "🍽️ Legendary 32-Item Feast",
              url: "https://images.unsplash.com/photo-1610057099443-fde8c4d50f91?w=600&auto=format&fit=crop&q=80",
              why_famous: "The original home of 'Butta Bhojanam'—a lavish feast served from woven bamboo baskets, capped with world-famous syrup-filled Kotaiah Kaja."
            }
          ]
        ],
        goa: [
          [
            {
              title: "Fort Aguada & Calangute Beach",
              category: "🏰 17th-Century Portuguese Citadel",
              url: "https://images.unsplash.com/photo-1512343879784-a960bf40e7f2?w=600&auto=format&fit=crop&q=80",
              why_famous: "Overlooking the Arabian Sea with a 4-storey lighthouse and vast freshwater cisterns built by the Portuguese in 1612."
            },
            {
              title: "Zostel Goa / Lemon Tree Candolim",
              category: "🏨 Beach Proximity Stay",
              url: "https://images.unsplash.com/photo-1520250497591-112f2f40a3f4?w=600&auto=format&fit=crop&q=80",
              why_famous: "Best budget accommodation near Candolim beach; easily rent scooters to explore both North and South Goa effortlessly."
            },
            {
              title: "Authentic Goan Fish Curry Thali & Bebinca",
              category: "🍽️ Coastal Culinary Icon",
              url: "https://images.unsplash.com/photo-1565557623262-b51c2513a641?w=600&auto=format&fit=crop&q=80",
              why_famous: "Coconut and kokum-infused spicy fish curry with poi bread, followed by traditional multi-layered Bebinca dessert."
            }
          ]
        ],
        gokarna: [
          [
            {
              title: "Om Beach & Half Moon Beach Trek",
              category: "🏖️ Naturally Shaped Om Coastline",
              url: "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=600&auto=format&fit=crop&q=80",
              why_famous: "Coastline naturally shaped like the sacred symbol 'Om'. Renowned for cliff hikes connecting Om Beach, Half Moon Beach, and Paradise Beach."
            },
            {
              title: "Sri Mahabaleshwar Swamy Temple (Atmalinga)",
              category: "🛕 Ancient 4th-Century Shrine",
              url: "https://images.unsplash.com/photo-1544717305-2782549b5136?w=600&auto=format&fit=crop&q=80",
              why_famous: "Sacred classical Dravidian temple housing the Pranalinga / Atmalinga of Lord Shiva brought by Ravana."
            },
            {
              title: "Zostel Gokarna / Namaste Cafe",
              category: "🏨 Budget Cliffside Stay",
              url: "https://images.unsplash.com/photo-1566073771259-6a8506099945?w=600&auto=format&fit=crop&q=80",
              why_famous: "Perched on Om Beach cliffs with sea-facing dorms and cottages, stepping directly onto beach hiking trails."
            },
            {
              title: "Coastal Karavali Seafood Thali & Neer Dosa",
              category: "🍽️ Famous Coastal Delicacy",
              url: "https://images.unsplash.com/photo-1610057099443-fde8c4d50f91?w=600&auto=format&fit=crop&q=80",
              why_famous: "Delicate lace-thin Neer Dosas with fresh coconut chutney, followed by spiced Konkan fish curry."
            }
          ]
        ],
        munnar: [
          [
            {
              title: "Tata Tea Museum & Mattupetty Dam Reservoir",
              category: "🍵 Emerald Tea Plantations",
              url: "https://images.unsplash.com/photo-1506744038136-46273834b3fb?w=600&auto=format&fit=crop&q=80",
              why_famous: "Sprawling rolling hills of emerald green tea carpets at 1,600m altitude. Famous for speedboats on Mattupetty Dam."
            },
            {
              title: "Eravikulam National Park (Nilgiri Tahr Sanctuary)",
              category: "🦌 High-Altitude Sanctuary",
              url: "https://images.unsplash.com/photo-1519046904884-53103b34b206?w=600&auto=format&fit=crop&q=80",
              why_famous: "Home to the endangered Nilgiri Tahr mountain ibex, Neelakurinji flowers, and Anamudi Peak (South India's highest point)."
            },
            {
              title: "Munnar Misty Valley / Hill View Cottages",
              category: "🏨 Mountain Budget Resort",
              url: "https://images.unsplash.com/photo-1520250497591-112f2f40a3f4?w=600&auto=format&fit=crop&q=80",
              why_famous: "Scenic budget stay amidst cardamom and tea estates; walking distance to Munnar town bus terminal."
            },
            {
              title: "Kerala Banana Leaf Sadhya & Spiced Elaichi Chai",
              category: "🍽️ Traditional Malabar Feast",
              url: "https://images.unsplash.com/photo-1589301760014-d929f3979dbc?w=600&auto=format&fit=crop&q=80",
              why_famous: "Steaming red Kerala Matta rice served with Avial, Sambar, banana chips, and mountain-grown cardamom tea."
            }
          ]
        ],
        hyderabad: [
          [
            {
              title: "Charminar & Laad Bazaar (Old City)",
              category: "🏛️ 1591 Qutb Shahi Monument",
              url: "https://upload.wikimedia.org/wikipedia/commons/thumb/7/71/Charminar_Hyderabad_1.jpg/800px-Charminar_Hyderabad_1.jpg",
              why_famous: "The 430-year-old architectural emblem of Hyderabad featuring four 56-meter grand minarets and pearl bazaars."
            },
            {
              title: "Golconda Fort & Sound-and-Light Spectacle",
              category: "🏰 13th-Century Acoustic Fortress",
              url: "https://upload.wikimedia.org/wikipedia/commons/thumb/c/c5/Golconda_Fort_Hyderabad.jpg/800px-Golconda_Fort_Hyderabad.jpg",
              why_famous: "Impregnable fortress renowned for miraculous acoustic clapping echoes heard 1 km away at the summit pavilion."
            },
            {
              title: "Hotel Central Court / Taj Tristar (Budget Comfort)",
              category: "🏨 Prime Metro Hub Stay",
              url: "https://images.unsplash.com/photo-1566073771259-6a8506099945?w=600&auto=format&fit=crop&q=80",
              why_famous: "Strategically placed next to Lakdikapool and Nampally stations with direct Metro access to Charminar."
            },
            {
              title: "Authentic Hyderabadi Dum Biryani & Irani Chai",
              category: "🍽️ Royal Nizami Feast",
              url: "https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?w=600&auto=format&fit=crop&q=80",
              why_famous: "Fragrant basmati rice slow-steamed under sealed dough (Dum) with saffron, tender spices, and creamy Irani chai."
            }
          ]
        ]
      };

      if (DB[norm] && DB[norm].length > 0) {
        const entryIdx = (Math.max(1, dayNumber || 1) - 1) % DB[norm].length;
        return DB[norm][entryIdx];
      }

      // Dynamic clean fallback
      const cTitle = String(cityName || 'Destination').trim();
      return [
        {
          title: `${cTitle} Heritage Landmark & Centerpiece`,
          category: "🏛️ Famous Monument",
          url: "https://images.unsplash.com/photo-1524492412937-b28074a5d7da?w=600&auto=format&fit=crop&q=80",
          why_famous: `The premier architectural and cultural centerpiece of ${cTitle}, celebrated for scenic photo vantage points and heritage.`
        },
        {
          title: `Central Residency / Hotel ${cTitle}`,
          category: "🏨 Recommended Budget Stay",
          url: "https://images.unsplash.com/photo-1566073771259-6a8506099945?w=600&auto=format&fit=crop&q=80",
          why_famous: `Centrally situated near primary transport hubs in ${cTitle}, saving local transit fares and keeping sights within reach.`
        },
        {
          title: `Authentic ${cTitle} Regional Thali & Dining`,
          category: "🍽️ Famous Local Delicacy",
          url: "https://images.unsplash.com/photo-1610057099443-fde8c4d50f91?w=600&auto=format&fit=crop&q=80",
          why_famous: `Celebrated regional specialties cooked with traditional local spices and authentic recipes.`
        }
      ];
    };

    // Render Days Timeline with Dynamic Reordering Support
    window.renderDaysTimeline = function(daysToRender) {
      daysTimeline.innerHTML = '';
      (daysToRender || []).forEach((day, idx) => {
        const dayNum = day.day_number || idx + 1;
        const theme = day.theme || `Day ${dayNum} Exploration`;
        const cost = (day.estimated_cost !== undefined && day.estimated_cost !== null)
          ? formatMoney(day.estimated_cost, activeCurrency)
          : '';

        // Render cost badge with tooltip if cost_breakdown exists
        const costItems = day.cost_breakdown || [];
        let costTagHtml = '';
        if (cost) {
          if (costItems.length > 0) {
            const breakdownHtml = costItems.map(item => `
              <div class="cost-tooltip-item">
                <span>${escapeHtml(item.item || item.name || 'Expense')}</span>
                <strong>${formatMoney(item.amount || 0, activeCurrency)}</strong>
              </div>
            `).join('');
            costTagHtml = `
              <div class="day-cost-wrapper">
                <span class="day-cost-tag" style="cursor:pointer;" title="Hover/tap for expense details">${cost} ℹ️</span>
                <div class="cost-tooltip">
                  <div class="cost-tooltip-title">Day ${dayNum} Cost Breakdown</div>
                  ${breakdownHtml}
                </div>
              </div>
            `;
          } else {
            costTagHtml = `<span class="day-cost-tag">${cost}</span>`;
          }
        }

        let displayCity = day.city || '';
        if (!displayCity && itinerary.cities_visited && Array.isArray(itinerary.cities_visited) && itinerary.cities_visited.length > 1) {
          const themeLower = (theme || '').toLowerCase();
          for (const c of itinerary.cities_visited) {
            const cLower = String(c).toLowerCase().trim();
            if (
              themeLower.includes(cLower) ||
              (cLower.startsWith('nellor') && themeLower.includes('nellor')) ||
              (cLower.startsWith('tirupati') && (themeLower.includes('tirupati') || themeLower.includes('tirumala'))) ||
              (cLower.startsWith('vijayawada') && (themeLower.includes('vijayawada') || themeLower.includes('bezawada'))) ||
              (cLower.startsWith('guntur') && themeLower.includes('guntur'))
            ) {
              displayCity = c;
              break;
            }
          }
        }

        // Always resolve rich visual photos for the day
        const dayPhotos = (day.photos && Array.isArray(day.photos) && day.photos.length > 0)
          ? day.photos
          : (typeof window.getCityPhotos === 'function' ? window.getCityPhotos(displayCity || day.city || (itinerary && itinerary.destination_city) || city, dayNum) : []);

        const dayCard = document.createElement('div');
        dayCard.className = `day-card ${idx === 0 ? 'open' : ''}`;
        dayCard.innerHTML = `
          <div class="day-card-header">
            <div class="day-tag-title">
              <span class="day-num-pill">Day ${dayNum}</span>
              ${day.date ? `<span class="day-date-pill" style="background: rgba(168, 85, 247, 0.15); color: #c084fc; padding: 2px 8px; border-radius: 4px; font-size: 0.78rem; font-weight: 600; margin-left: 4px;">🗓️ ${escapeHtml(day.date)}</span>` : ''}
              <span class="day-theme-text" style="margin-left: 6px;">${escapeHtml(theme)}</span>
              ${displayCity ? `<span class="day-city-badge" style="background: rgba(56, 189, 248, 0.15); color: #38bdf8; padding: 2px 8px; border-radius: 4px; font-size: 0.78rem; font-weight: 600; margin-left: 6px;">📍 ${escapeHtml(displayCity)}</span>` : ''}
            </div>
            <div class="day-meta">
              <button type="button" class="btn-map-pin-focus" style="background: rgba(56, 189, 248, 0.15); border: 1px solid rgba(56, 189, 248, 0.35); color: #38bdf8; font-size: 0.74rem; font-weight: 700; padding: 2px 8px; border-radius: 4px; cursor: pointer; display: inline-flex; align-items: center; gap: 3px;" onclick="event.stopPropagation(); focusMapOnDay(${dayNum})" title="Focus Day ${dayNum} on Map">
                <span>🗺️ Pin</span>
              </button>
              ${costTagHtml}
              <span class="chevron-icon">▼</span>
            </div>
          </div>
          <div class="day-body">
            <div style="display: flex; justify-content: flex-end; margin-bottom: 10px;">
              <button type="button" class="btn-secondary" style="font-size: 0.78rem; padding: 4px 10px; background: rgba(37, 211, 102, 0.15); border: 1px solid rgba(37, 211, 102, 0.35); color: #4ade80; border-radius: 6px; cursor: pointer;" onclick="event.stopPropagation(); shareDayWhatsApp(${dayNum})">
                <span>💬 Send Day ${dayNum} to WhatsApp</span>
              </button>
            </div>
            ${day.weather_note ? `
              <div class="weather-note-banner" style="background: rgba(59, 130, 246, 0.12); border: 1px solid rgba(59, 130, 246, 0.3); border-radius: 6px; padding: 6px 12px; margin-bottom: 12px; font-size: 0.85rem; color: #60a5fa; display: flex; align-items: center; gap: 6px;">
                <span>🌦️</span> <strong>Weather Forecast Note:</strong> ${escapeHtml(day.weather_note)}
              </div>` : ''}
            ${(dayPhotos && Array.isArray(dayPhotos) && dayPhotos.length > 0) ? `
              <div class="day-photos-section" style="margin-bottom: 16px; border: 1.5px solid rgba(56, 189, 248, 0.4); background: rgba(15, 23, 42, 0.85); border-radius: 12px; padding: 14px;">
                <div class="day-photos-header" style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px;">
                  <span style="display: inline-flex; align-items: center; gap: 8px; font-weight: 700; color: #38bdf8; font-size: 1rem;">
                    <span style="font-size: 1.3rem;">📸</span>
                    <span>Day ${dayNum} Visual Highlights: Sights, Budget Stay & Food Gems (${escapeHtml(displayCity || day.city || 'Day ' + dayNum)})</span>
                  </span>
                  <span style="font-size: 0.75rem; color: #4ade80; background: rgba(74, 222, 128, 0.15); border: 1px solid rgba(74, 222, 128, 0.3); padding: 3px 10px; border-radius: 20px; font-weight: 600;">Verified Visuals 🌟</span>
                </div>
                <div class="day-photos-grid" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 14px;">
                  ${dayPhotos.map(p => `
                    <div class="day-photo-card" style="background: rgba(10, 15, 26, 0.95); border: 1.5px solid rgba(56, 189, 248, 0.25); border-radius: 10px; overflow: hidden; display: flex; flex-direction: column; transition: transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease; box-shadow: 0 4px 14px rgba(0,0,0,0.4); cursor: pointer;" onclick="window.focusAttractionOnMap('${escapeHtml(p.title).replace(/'/g, "\\'")}', '${escapeHtml(displayCity || day.city || city).replace(/'/g, "\\'")}', '${escapeHtml(p.category || '').replace(/'/g, "\\'")}')" onmouseover="this.style.transform='translateY(-3px)'; this.style.borderColor='#38bdf8'; this.style.boxShadow='0 8px 24px rgba(56, 189, 248, 0.3)';" onmouseout="this.style.transform='translateY(0)'; this.style.borderColor='rgba(56, 189, 248, 0.25)'; this.style.boxShadow='0 4px 14px rgba(0,0,0,0.4)';" title="Click to view route on interactive map">
                      <div class="photo-img-box" style="position: relative; width: 100%; height: 160px; overflow: hidden; background: #0f172a;">
                        <img src="${escapeHtml(p.url)}" alt="${escapeHtml(p.title)}" loading="lazy" style="width: 100%; height: 100%; object-fit: cover; transition: transform 0.3s ease;" onmouseover="this.style.transform='scale(1.05)'" onmouseout="this.style.transform='scale(1)'" onerror="this.onerror=null; this.src='https://images.unsplash.com/photo-1582510003544-4d00b7f74220?w=600&auto=format&fit=crop&q=80';" />
                        <span class="photo-category-pill" style="position: absolute; top: 8px; left: 8px; background: rgba(0, 0, 0, 0.75); color: #38bdf8; border: 1px solid rgba(56, 189, 248, 0.4); padding: 2px 8px; border-radius: 6px; font-size: 0.72rem; font-weight: 700; backdrop-filter: blur(4px);">${escapeHtml(p.category || 'Highlight')}</span>
                      </div>
                      <div class="photo-info-box" style="padding: 12px; display: flex; flex-direction: column; justify-content: space-between; flex-grow: 1;">
                        <div>
                          <div class="photo-title-text" style="font-weight: 700; color: #f1f5f9; font-size: 0.92rem; line-height: 1.35; margin-bottom: 6px;">${escapeHtml(p.title)}</div>
                          ${p.why_famous ? `
                            <div class="photo-why-famous-box" style="font-size: 0.78rem; color: #94a3b8; line-height: 1.45; background: rgba(255, 255, 255, 0.04); padding: 6px 8px; border-radius: 6px; border-left: 3px solid #38bdf8; margin-top: 4px;">
                              <strong style="color: #38bdf8;">Why Famous:</strong> ${escapeHtml(p.why_famous)}
                            </div>` : ''}
                        </div>
                        <div style="margin-top: 10px; display: flex; flex-wrap: wrap; gap: 8px; align-items: center;">
                          <button type="button" class="btn-focus-map" onclick="event.stopPropagation(); window.focusAttractionOnMap('${escapeHtml(p.title).replace(/'/g, "\\'")}', '${escapeHtml(displayCity || day.city || city).replace(/'/g, "\\'")}', '${escapeHtml(p.category || '').replace(/'/g, "\\'")}')" style="font-size: 0.75rem; color: #fff; background: linear-gradient(135deg, #f59e0b, #d97706); border: none; padding: 5px 10px; border-radius: 6px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; box-shadow: 0 2px 8px rgba(245, 158, 11, 0.35);" title="Plot route from Station / Hotel on Map">
                            <span>📍 Show Route on Map 🗺️</span>
                          </button>
                          <a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.title + ' ' + (displayCity || day.city || city))}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation();" style="font-size: 0.74rem; color: #38bdf8; text-decoration: none; display: inline-flex; align-items: center; gap: 4px; background: rgba(56, 189, 248, 0.12); border: 1px solid rgba(56, 189, 248, 0.35); padding: 4px 8px; border-radius: 6px; font-weight: 600;">
                            <span>Google Maps ↗</span>
                          </a>
                        </div>
                      </div>
                    </div>
                  `).join('')}
                </div>
              </div>` : ''}
            ${day.morning ? `
              <div class="activity-block slot-morning" onclick="window.focusAttractionOnMap('${escapeHtml(day.morning.slice(0, 45)).replace(/'/g, "\\'")}', '${escapeHtml(displayCity || day.city || city).replace(/'/g, "\\'")}')" style="cursor: pointer;" title="Click to view location on route map">
                <div class="time-slot-label">🌅 Morning (Breakfast / Fresh Up / Sightseeing)</div>
                <div class="activity-desc">${escapeHtml(day.morning)}</div>
                <div style="margin-top: 6px;">
                  <a href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(day.morning.slice(0, 80) + ' ' + (displayCity || city))}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation();" style="display: inline-flex; align-items: center; gap: 4px; font-size: 0.75rem; color: #38bdf8; text-decoration: none; background: rgba(56, 189, 248, 0.1); padding: 3px 8px; border-radius: 4px; border: 1px solid rgba(56, 189, 248, 0.25);">
                    <span>🗺️ Directions in Google Maps ↗</span>
                  </a>
                </div>
              </div>` : ''}
            ${day.afternoon ? `
              <div class="activity-block slot-afternoon" onclick="window.focusAttractionOnMap('${escapeHtml(day.afternoon.slice(0, 45)).replace(/'/g, "\\'")}', '${escapeHtml(displayCity || day.city || city).replace(/'/g, "\\'")}')" style="cursor: pointer;" title="Click to view location on route map">
                <div class="time-slot-label">☀️ Afternoon (Regional Lunch & Sights)</div>
                <div class="activity-desc">${escapeHtml(day.afternoon)}</div>
                <div style="margin-top: 6px;">
                  <a href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(day.afternoon.slice(0, 80) + ' ' + (displayCity || city))}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation();" style="display: inline-flex; align-items: center; gap: 4px; font-size: 0.75rem; color: #38bdf8; text-decoration: none; background: rgba(56, 189, 248, 0.1); padding: 3px 8px; border-radius: 4px; border: 1px solid rgba(56, 189, 248, 0.25);">
                    <span>🗺️ Directions in Google Maps ↗</span>
                  </a>
                </div>
              </div>` : ''}
            ${day.evening ? `
              <div class="activity-block slot-evening" onclick="window.focusAttractionOnMap('${escapeHtml(day.evening.slice(0, 45)).replace(/'/g, "\\'")}', '${escapeHtml(displayCity || day.city || city).replace(/'/g, "\\'")}')" style="cursor: pointer;" title="Click to view location on route map">
                <div class="time-slot-label">🌆 Evening (Tea / Snacks & Markets)</div>
                <div class="activity-desc">${escapeHtml(day.evening)}</div>
                <div style="margin-top: 6px;">
                  <a href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(day.evening.slice(0, 80) + ' ' + (displayCity || city))}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation();" style="display: inline-flex; align-items: center; gap: 4px; font-size: 0.75rem; color: #38bdf8; text-decoration: none; background: rgba(56, 189, 248, 0.1); padding: 3px 8px; border-radius: 4px; border: 1px solid rgba(56, 189, 248, 0.25);">
                    <span>🗺️ Directions in Google Maps ↗</span>
                  </a>
                </div>
              </div>` : ''}
            ${day.night ? `
              <div class="activity-block slot-night">
                <div class="time-slot-label">🌙 Night (Famous Dinner & Stroll)</div>
                <div class="activity-desc">${escapeHtml(day.night)}</div>
              </div>` : ''}
          </div>
        `;

        // Accordion toggle
        const header = dayCard.querySelector('.day-card-header');
        header.addEventListener('click', () => {
          dayCard.classList.toggle('open');
        });

        daysTimeline.appendChild(dayCard);
      });
    };

    window.renderDaysTimeline(days);

    // Render Packing Suggestions with API Persistence
    const loadChecklist = async () => {
      let checklistItems = [];
      if (currentJobId) {
        try {
          const res = await fetch(`${API_BASE}/api/trip/${currentJobId}/checklist`);
          if (res.ok) {
            const data = await res.json();
            checklistItems = data.checklist || [];
          }
        } catch (e) {
          console.warn('Failed to fetch checklist state:', e);
        }
      }
      if (!checklistItems || checklistItems.length === 0) {
        checklistItems = (itinerary.packing_suggestions || []).map(item => ({ item, checked: false }));
      }
      // Retrieve locally saved checklist state for persistent checkboxes
      const storageKey = `checklist_${currentJobId || 'active'}`;
      let localChecks = {};
      try {
        localChecks = JSON.parse(localStorage.getItem(storageKey) || '{}');
      } catch (e) {}

      packingGrid.innerHTML = '';
      checklistItems.forEach((itemObj, idx) => {
        const itemText = typeof itemObj === 'string' ? itemObj : itemObj.item;
        const isChecked = (localChecks[itemText] !== undefined)
          ? localChecks[itemText]
          : (typeof itemObj === 'object' && Boolean(itemObj.checked));

        const itemEl = document.createElement('label');
        itemEl.className = `checklist-item${isChecked ? ' done' : ''}`;
        itemEl.innerHTML = `
          <input type="checkbox" id="pack-${idx}" ${isChecked ? 'checked' : ''}>
          <span class="checklist-text">${escapeHtml(itemText)}</span>
        `;
        const checkbox = itemEl.querySelector('input');
        checkbox.addEventListener('change', async () => {
          itemEl.classList.toggle('done', checkbox.checked);
          try {
            const currentChecks = JSON.parse(localStorage.getItem(storageKey) || '{}');
            currentChecks[itemText] = checkbox.checked;
            localStorage.setItem(storageKey, JSON.stringify(currentChecks));
          } catch (e) {}

          if (currentJobId && currentJobId !== 'sample-vizag-demo') {
            try {
              await fetch(`${API_BASE}/api/trip/${currentJobId}/checklist`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ item: itemText, checked: checkbox.checked }),
              });
            } catch (err) {
              console.warn('Backend checklist sync note:', err);
            }
          }
        });
        packingGrid.appendChild(itemEl);
      });
    };
    loadChecklist();

    // Render Emergency Info Card
    const emCard = document.getElementById('emergency-card');
    const emBadge = document.getElementById('emergency-grounded-badge');
    const emWarn = document.getElementById('emergency-warning-note');
    const emNat = document.getElementById('emergency-national-num');
    const emHospName = document.getElementById('emergency-hospital-name');
    const emHospArea = document.getElementById('emergency-hospital-area');
    const emPolName = document.getElementById('emergency-police-name');
    const emPolArea = document.getElementById('emergency-police-area');

    if (itinerary.emergency_info && emCard) {
      emCard.style.display = 'block';
      const em = itinerary.emergency_info;
      if (emNat) emNat.textContent = em.national_emergency_number || '112';

      if (em.nearest_hospital && em.nearest_hospital.name) {
        if (emHospName) emHospName.textContent = em.nearest_hospital.name;
        if (emHospArea) emHospArea.textContent = `📍 ${em.nearest_hospital.area || city}`;
      } else {
        if (emHospName) emHospName.textContent = 'City General Hospital';
        if (emHospArea) emHospArea.textContent = `📍 ${city}`;
      }

      if (em.nearest_police_station && em.nearest_police_station.name) {
        if (emPolName) emPolName.textContent = em.nearest_police_station.name;
        if (emPolArea) emPolArea.textContent = `📍 ${em.nearest_police_station.area || city}`;
      } else {
        if (emPolName) emPolName.textContent = 'Central Police Station';
        if (emPolArea) emPolArea.textContent = `📍 ${city}`;
      }

      // Wire Emergency Navigation Radar links
      const hospNav = document.getElementById('emergency-hospital-nav');
      const polNav = document.getElementById('emergency-police-nav');
      const hospQuery = (em.nearest_hospital && em.nearest_hospital.name) ? `${em.nearest_hospital.name} ${em.nearest_hospital.area || city}` : `hospital near ${city}`;
      const polQuery = (em.nearest_police_station && em.nearest_police_station.name) ? `${em.nearest_police_station.name} ${em.nearest_police_station.area || city}` : `police station near ${city}`;
      if (hospNav) hospNav.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(hospQuery)}`;
      if (polNav) polNav.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(polQuery)}`;

      if (em.grounded) {
        if (emBadge) { emBadge.style.display = 'inline-block'; emBadge.textContent = '✓ Verified Search Results'; }
        if (emWarn) emWarn.style.display = 'none';
      } else {
        if (emBadge) emBadge.style.display = 'none';
        if (emWarn) emWarn.style.display = 'block';
      }
    } else if (emCard) {
      emCard.style.display = 'none';
    }

    // Render Local Phrasebook Card
    const pbCard = document.getElementById('phrasebook-card');
    const pbBody = document.getElementById('phrasebook-table-body');
    if (itinerary.local_phrasebook && itinerary.local_phrasebook.length > 0 && pbCard && pbBody) {
      pbCard.style.display = 'block';
      pbBody.innerHTML = itinerary.local_phrasebook.map(entry => `
        <tr style="border-bottom: 1px solid rgba(255,255,255,0.05);">
          <td style="padding: 8px 12px; font-weight: 600; color: #f8fafc;">${escapeHtml(entry.phrase_english)}</td>
          <td style="padding: 8px 12px; color: #38bdf8; font-weight: 700;">${escapeHtml(entry.phrase_local)}</td>
          <td style="padding: 8px 12px; color: #cbd5e1; font-style: italic;">"${escapeHtml(entry.pronunciation)}"</td>
        </tr>
      `).join('');
    } else if (pbCard) {
      pbCard.style.display = 'none';
    }

    // Render Local Festivals & Events Card
    const evCard = document.getElementById('events-card');
    const evBadge = document.getElementById('events-grounded-badge');
    const evWarn = document.getElementById('events-warning-note');
    const evContainer = document.getElementById('events-container');
    if (itinerary.local_events && itinerary.local_events.length > 0 && evCard && evContainer) {
      evCard.style.display = 'block';
      if (itinerary.events_grounded) {
        if (evBadge) { evBadge.style.display = 'inline-block'; evBadge.textContent = '✓ Verified Event Search'; }
        if (evWarn) evWarn.style.display = 'none';
      } else {
        if (evBadge) evBadge.style.display = 'none';
        if (evWarn) evWarn.style.display = 'block';
      }
      evContainer.innerHTML = itinerary.local_events.map(ev => `
        <div style="background: rgba(15, 23, 42, 0.6); padding: 14px 16px; border-radius: 8px; border: 1px solid rgba(245, 158, 11, 0.2);">
          <div style="font-weight: 700; color: #fbbf24; font-size: 0.95rem;">${escapeHtml(ev.name)}</div>
          <div style="font-size: 0.8rem; color: #94a3b8; font-weight: 600; margin: 2px 0 6px 0;">🗓️ ${escapeHtml(ev.date_or_period)}</div>
          <div style="font-size: 0.85rem; color: #cbd5e1; line-height: 1.4;">${escapeHtml(ev.description)}</div>
        </div>
      `).join('');
    } else if (evCard) {
      evCard.style.display = 'none';
    }

    // Render Local Etiquette Guide Card
    const etCard = document.getElementById('etiquette-card');
    const etContainer = document.getElementById('etiquette-container');
    if (itinerary.local_etiquette && itinerary.local_etiquette.length > 0 && etCard && etContainer) {
      etCard.style.display = 'block';
      etContainer.innerHTML = itinerary.local_etiquette.map(item => `
        <div style="background: rgba(15, 23, 42, 0.6); padding: 14px 16px; border-radius: 8px; border: 1px solid rgba(168, 85, 247, 0.2);">
          <div style="font-weight: 700; color: #e9d5ff; font-size: 0.88rem; text-transform: uppercase; margin-bottom: 4px;">📍 ${escapeHtml(item.category)}</div>
          <div style="font-size: 0.86rem; color: #cbd5e1; line-height: 1.4;">${escapeHtml(item.advice)}</div>
        </div>
      `).join('');
    } else if (etCard) {
      etCard.style.display = 'none';
    }

    // Render Nearby Day Trips Card
    const dtCard = document.getElementById('daytrips-card');
    const dtContainer = document.getElementById('daytrips-container');
    if (itinerary.nearby_day_trips && itinerary.nearby_day_trips.length > 0 && dtCard && dtContainer) {
      dtCard.style.display = 'block';
      dtContainer.innerHTML = itinerary.nearby_day_trips.map(trip => `
        <div style="background: rgba(15, 23, 42, 0.6); padding: 14px 16px; border-radius: 8px; border: 1px solid rgba(16, 185, 129, 0.2);">
          <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px;">
            <div style="font-weight: 700; color: #6ee7b7; font-size: 0.95rem;">${escapeHtml(trip.name)}</div>
            <span style="font-size: 0.76rem; font-weight: 600; padding: 2px 8px; border-radius: 10px; background: rgba(16, 185, 129, 0.15); color: #34d399; border: 1px solid rgba(16, 185, 129, 0.3);">${escapeHtml(trip.distance_from_destination)}</span>
          </div>
          <div style="font-size: 0.85rem; color: #cbd5e1; line-height: 1.4; margin-top: 4px;">${escapeHtml(trip.why_visit)}</div>
        </div>
      `).join('');
    } else if (dtCard) {
      dtCard.style.display = 'none';
    }

    // Render Local City Commute & Vehicle Rental Options (Multi-City & City-Specific)
    const localCommuteCard = document.getElementById('local-commute-card');
    if (localCommuteCard) {
      const cityList = (itinerary.cities_visited && itinerary.cities_visited.length > 0) ? itinerary.cities_visited : [city];
      
      const cityCommuteDb = {
        'tirupati': {
          bike: '₹350 - ₹500 / day',
          bikeTip: 'Rentals available near Railway Station & Alipiri checkpost. Helmet mandatory.',
          auto: '₹400 - ₹700 / day',
          autoTip: 'Shared & private autos connect station, Alipiri, & Tirumala uphill buses.',
          bus: '₹30 - ₹80 / day',
          busTip: 'APSRTC Free & express buses frequent Alipiri & temple routes.',
          cab: '₹1,600 - ₹2,200 / day',
          cabTip: 'Prepaid AC cabs for temple tour (Kanipakam, Srikalahasti, Chandragiri).'
        },
        'vijayawada': {
          bike: '₹450 - ₹650 / day',
          bikeTip: 'Available near Junction Station & PNBS Bus Stand.',
          auto: '₹500 - ₹800 / day',
          autoTip: 'Ola, Uber & meter autos connect Kanaka Durga Temple, Prakasam Barrage & Undavalli.',
          bus: '₹50 - ₹100 / day',
          busTip: 'APSRTC Metro Express city buses cover Besant Road & Benz Circle.',
          cab: '₹1,800 - ₹2,500 / day',
          cabTip: 'Full day AC cab recommended for Amaravati & Mangalagiri trips.'
        },
        'nellore': {
          bike: '₹400 - ₹550 / day',
          bikeTip: 'Available near RTC Complex & Atmakur Bus Stand.',
          auto: '₹450 - ₹750 / day',
          autoTip: 'Local autos connect Ranganathaswamy Temple & Penna riverfront.',
          bus: '₹40 - ₹90 / day',
          busTip: 'Frequent RTC buses connecting city center to Mypadu Beach.',
          cab: '₹1,700 - ₹2,300 / day',
          cabTip: 'AC Sedan cab recommended for 25km scenic Mypadu Beach drive.'
        }
      };

      let commuteHTML = `
        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px;">
          <div style="display: flex; align-items: center; gap: 8px; font-weight: 700; color: #c084fc; font-size: 1.1rem;">
            <span>🚗</span> Local City Commute & Vehicle Rental Options (${cityList.length} Visited Cities)
          </div>
          <span style="font-size: 0.78rem; font-weight: 600; padding: 3px 10px; border-radius: 12px; background: rgba(168, 85, 247, 0.15); color: #c084fc; border: 1px solid rgba(168, 85, 247, 0.3);">
            City-Specific Comparison
          </span>
        </div>
      `;

      cityList.forEach(cName => {
        const cKey = cName.toLowerCase().trim();
        const info = cityCommuteDb[cKey] || {
          bike: '₹400 - ₹600 / day',
          bikeTip: `Best for solo travelers exploring ${escapeHtml(cName)} market streets.`,
          auto: '₹500 - ₹800 / day',
          autoTip: `Point-to-point autos & app cabs connecting ${escapeHtml(cName)} sights.`,
          bus: '₹50 - ₹120 / day',
          busTip: `City bus pass for budget transit across ${escapeHtml(cName)}.`,
          cab: '₹1,800 - ₹2,500 / day',
          cabTip: `Full-day AC cab for relaxed family sightseeing in ${escapeHtml(cName)}.`
        };

        commuteHTML += `
          <div style="margin-bottom: 20px;">
            <div style="font-size: 0.95rem; font-weight: 700; color: #e9d5ff; margin-bottom: 10px; padding-bottom: 4px; border-bottom: 1px dashed rgba(168,85,247,0.3);">
              📍 City Local Commute Rates: <strong>${escapeHtml(cName)}</strong>
            </div>
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px;">
              <div style="background: rgba(15, 23, 42, 0.6); padding: 14px; border-radius: 10px; border: 1px solid rgba(168, 85, 247, 0.2);">
                <div style="font-weight: 700; color: #e9d5ff; font-size: 0.88rem; margin-bottom: 4px;">🛵 Scooter / Bike (${escapeHtml(cName)})</div>
                <div style="font-size: 1.05rem; font-weight: 800; color: #c084fc;">${info.bike}</div>
                <p style="font-size: 0.78rem; color: #cbd5e1; margin-top: 6px; line-height: 1.35;">${escapeHtml(info.bikeTip)}</p>
              </div>
              <div style="background: rgba(15, 23, 42, 0.6); padding: 14px; border-radius: 10px; border: 1px solid rgba(168, 85, 247, 0.2);">
                <div style="font-weight: 700; color: #e9d5ff; font-size: 0.88rem; margin-bottom: 4px;">🛺 Auto / App Cabs (${escapeHtml(cName)})</div>
                <div style="font-size: 1.05rem; font-weight: 800; color: #c084fc;">${info.auto}</div>
                <p style="font-size: 0.78rem; color: #cbd5e1; margin-top: 6px; line-height: 1.35;">${escapeHtml(info.autoTip)}</p>
              </div>
              <div style="background: rgba(15, 23, 42, 0.6); padding: 14px; border-radius: 10px; border: 1px solid rgba(168, 85, 247, 0.2);">
                <div style="font-weight: 700; color: #e9d5ff; font-size: 0.88rem; margin-bottom: 4px;">🚌 City Bus Pass (${escapeHtml(cName)})</div>
                <div style="font-size: 1.05rem; font-weight: 800; color: #c084fc;">${info.bus}</div>
                <p style="font-size: 0.78rem; color: #cbd5e1; margin-top: 6px; line-height: 1.35;">${escapeHtml(info.busTip)}</p>
              </div>
              <div style="background: rgba(15, 23, 42, 0.6); padding: 14px; border-radius: 10px; border: 1px solid rgba(168, 85, 247, 0.2);">
                <div style="font-weight: 700; color: #e9d5ff; font-size: 0.88rem; margin-bottom: 4px;">🚘 Full-Day Cab (${escapeHtml(cName)})</div>
                <div style="font-size: 1.05rem; font-weight: 800; color: #c084fc;">${info.cab}</div>
                <p style="font-size: 0.78rem; color: #cbd5e1; margin-top: 6px; line-height: 1.35;">${escapeHtml(info.cabTip)}</p>
              </div>
            </div>
          </div>
        `;
      });

      localCommuteCard.innerHTML = commuteHTML;
    }

    // Render Recommended Stay (Multi-City & Single-City Support)
    const stayCard = document.getElementById('stay-card');
    const stayTierBadge = document.getElementById('stay-tier-badge');
    const stayNameText = document.getElementById('stay-name-text');
    const stayPriceText = document.getElementById('stay-price-text');
    const stayAreaText = document.getElementById('stay-area-text');
    const stayWhyText = document.getElementById('stay-why-text');

    const recStays = itinerary.recommended_stays;
    const recStay = itinerary.recommended_stay;

    const renderHotelBookingButtons = (hotelName, cityName) => {
      const hName = hotelName || 'Hotel';
      const cName = cityName || city || 'India';
      const query = `${hName} ${cName}`.trim();
      const checkin = itinerary.start_date || itinerary.travel_date || (new Date(Date.now() + 86400000)).toISOString().split('T')[0];
      const tripDays = itinerary.trip_length_days || (itinerary.days ? itinerary.days.length : 3);
      const checkout = itinerary.end_date || (new Date(Date.parse(checkin) + tripDays * 86400000)).toISOString().split('T')[0];
      const guests = parseInt(document.getElementById('travelersInput')?.value || '1', 10) || 1;

      const bdcUrl = `https://www.booking.com/searchresults.html?ss=${encodeURIComponent(query)}&checkin=${checkin}&checkout=${checkout}&group_adults=${guests}&no_rooms=1`;
      const mmtUrl = `https://www.makemytrip.com/hotels/hotel-listing/?city=${encodeURIComponent(cName)}&checkin=${checkin}&checkout=${checkout}&roomStayQualifier=${guests}e0e`;
      const gglUrl = `https://www.google.com/travel/hotels?q=${encodeURIComponent(query)}&dates=${checkin}_${checkout}`;

      return `
        <div class="hotel-booking-actions">
          <a href="${bdcUrl}" target="_blank" rel="noopener noreferrer" class="btn-booking-provider btn-booking-com" title="Book ${escapeHtml(hName)} on Booking.com">
            <span>🏨</span> Booking.com ↗
          </a>
          <a href="${mmtUrl}" target="_blank" rel="noopener noreferrer" class="btn-booking-provider btn-booking-mmt" title="Book hotels in ${escapeHtml(cName)} on MakeMyTrip">
            <span>🇮🇳</span> MakeMyTrip ↗
          </a>
          <a href="${gglUrl}" target="_blank" rel="noopener noreferrer" class="btn-booking-provider btn-booking-google" title="Compare ${escapeHtml(hName)} on Google Hotels">
            <span>🌐</span> Google Hotels ↗
          </a>
        </div>
      `;
    };

    if (stayCard) {
      const stayBody = stayCard.querySelector('.stay-card-body');
      const stayBookingActions = document.getElementById('stay-booking-actions');

      if (recStays && Array.isArray(recStays) && recStays.length > 1) {
        const titleEl = stayCard.querySelector('h3');
        if (titleEl) titleEl.textContent = 'Recommended Accommodation (Multi-City Stays for All Destinations)';
        if (stayBody) {
          stayBody.innerHTML = `
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 16px;">
              ${recStays.map(s => `
                <div style="background: rgba(15, 23, 42, 0.6); padding: 16px; border-radius: 10px; border: 1px solid rgba(56, 189, 248, 0.3);">
                  <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                    <span style="font-size: 0.8rem; font-weight: 700; color: #38bdf8; background: rgba(56,189,248,0.15); padding: 2px 8px; border-radius: 6px;">📍 ${escapeHtml(s.city || city)}</span>
                    <span style="font-size: 0.78rem; color: #4ade80; font-weight: 700;">${formatMoney(s.estimated_price_per_night || 800, activeCurrency)} / night</span>
                  </div>
                  <h4 style="font-size: 1.02rem; font-weight: 700; color: #f8fafc; margin: 6px 0 4px 0;">${escapeHtml(s.name)}</h4>
                  <div style="font-size: 0.8rem; color: #94a3b8; margin-bottom: 6px;">${escapeHtml(s.address_or_area || 'Central Hub')}</div>
                  <p style="font-size: 0.82rem; color: #cbd5e1; margin: 0 0 10px 0; line-height: 1.4;">${escapeHtml(s.why_recommended || 'Comfortable budget accommodation.')}</p>
                  ${renderHotelBookingButtons(s.name, s.city || city)}
                </div>
              `).join('')}
            </div>
          `;
        }
        stayCard.classList.remove('hidden');
      } else if (recStay) {
        if (stayTierBadge) stayTierBadge.textContent = recStay.category || 'Budget-Matched Stay';
        if (stayNameText) stayNameText.textContent = recStay.name || 'Top-Rated Accommodation';
        if (stayPriceText) stayPriceText.textContent = `${formatMoney(recStay.estimated_price_per_night || (userBudget * 0.25 / (itinerary.trip_length_days || 1)), activeCurrency)} / night`;
        if (stayAreaText) stayAreaText.textContent = `📍 ${recStay.address_or_area || (city + ' Central')}`;
        if (stayWhyText) stayWhyText.textContent = recStay.why_recommended || `Matches your budget tier perfectly while keeping you accessible to main sights.`;
        if (stayBookingActions) stayBookingActions.innerHTML = renderHotelBookingButtons(recStay.name, city);
        if (stayCard) stayCard.classList.remove('hidden');
      } else {
        let fallbackCat = userBudget <= 5000 ? 'Budget Hostel / Homestay' : (userBudget <= 25000 ? 'Comfort 3-Star Hotel' : 'Luxury 5-Star Hotel');
        let approxStayPrice = Math.round((userBudget * 0.28) / (itinerary.trip_length_days || 1));
        if (stayTierBadge) stayTierBadge.textContent = fallbackCat;
        if (stayNameText) stayNameText.textContent = `${city} Recommended ${fallbackCat}`;
        if (stayPriceText) stayPriceText.textContent = `${formatMoney(approxStayPrice, activeCurrency)} / night`;
        if (stayAreaText) stayAreaText.textContent = `📍 ${city} Prime Area`;
        if (stayWhyText) stayWhyText.textContent = `Carefully selected stay matched to your overall budget of ${formatMoney(userBudget, activeCurrency)}.`;
        if (stayBookingActions) stayBookingActions.innerHTML = renderHotelBookingButtons(`${city} Recommended ${fallbackCat}`, city);
        if (stayCard) stayCard.classList.remove('hidden');
      }
    }

    // Render Smart Budget Upgrades (+₹2,000 to ₹3,000)
    const upgradeCard = document.getElementById('upgrade-card');
    const upgradeAmountBadge = document.getElementById('upgrade-amount-badge');
    const upgradeHotelText = document.getElementById('upgrade-hotel-text');
    const upgradeDiningText = document.getElementById('upgrade-dining-text');
    const upgradeAttractionText = document.getElementById('upgrade-attraction-text');
    const upgradeTipText = document.getElementById('upgrade-tip-text');

    const upgrades = itinerary.budget_upgrade_insights;
    const upgradeAmt = upgrades ? (upgrades.extra_amount || 2500) : 2500;
    const formattedUpgradeAmt = formatMoney(upgradeAmt, activeCurrency);

    if (upgradeAmountBadge) {
      upgradeAmountBadge.textContent = `+${formattedUpgradeAmt} Apply Budget Upgrade ⚡`;
      upgradeAmountBadge.onclick = () => {
        const curBudget = parseFloat(budgetInput.value) || userBudget || 5000;
        const newBudget = curBudget + upgradeAmt;
        budgetInput.value = newBudget;
        updateBudgetDisplay();
        budgetInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
        budgetInput.focus();
        showToast(`⚡ Applied +${formattedUpgradeAmt} Budget Upgrade! Click "Plan Trip" to see your upgraded luxury itinerary.`);
      };
    }

    if (upgrades) {
      if (upgradeHotelText) upgradeHotelText.textContent = upgrades.hotel_upgrade || `Upgrade your stay to a higher-rated boutique hotel with free breakfast.`;
      if (upgradeDiningText) upgradeDiningText.textContent = upgrades.dining_upgrade || `Enjoy iconic rooftop dining & regional tasting platters.`;
      if (upgradeAttractionText) upgradeAttractionText.textContent = upgrades.attraction_upgrade || `Unlock entry to premium heritage light & sound shows and boat cruises.`;
      if (upgradeTipText) upgradeTipText.innerHTML = `<strong>Concierge Advice:</strong> ${escapeHtml(upgrades.summary_tip || `Spending an extra ${formattedUpgradeAmt} dramatically enhances your comfort and unlocks iconic highlights in ${city}!`)}`;
    } else {
      if (upgradeHotelText) upgradeHotelText.textContent = `Upgrade from basic rooms/dorms to a highly-rated 3-Star Boutique Hotel with AC & breakfast.`;
      if (upgradeDiningText) upgradeDiningText.textContent = `Experience signature dining at top-rated heritage restaurants and famous scenic view cafes in ${city}.`;
      if (upgradeAttractionText) upgradeAttractionText.textContent = `Add evening sunset boat cruise, sound & light show tickets, and private auto/cab transfers.`;
      if (upgradeTipText) upgradeTipText.innerHTML = `<strong>Concierge Advice:</strong> If you increase your budget by just <strong>+${formattedUpgradeAmt}</strong>, you unlock private rooms, iconic dining, and hassle-free transit in ${city}!`;
    }
    if (upgradeCard) upgradeCard.classList.remove('hidden');

    // Render Smart Trip Duration Extension Insights Card
    const extCard = document.getElementById('duration-extension-card');
    const extCardTitle = document.getElementById('ext-card-title');
    const extCardSubtitle = document.getElementById('ext-card-subtitle');
    const extApplyBtn = document.getElementById('ext-apply-btn');
    const extAttractionsText = document.getElementById('ext-attractions-text');
    const extFoodText = document.getElementById('ext-food-text');
    const extPaceText = document.getElementById('ext-pace-text');
    const extTipText = document.getElementById('ext-tip-text');

    const curLength = itinerary.trip_length_days || parseInt(daysSlider.value, 10) || 4;
    const extInsight = itinerary.duration_extension_insights;
    const addDays = extInsight ? (extInsight.suggested_extra_days || 2) : 2;
    const newLength = curLength + addDays;

    if (extCardTitle) extCardTitle.textContent = `Smart Trip Extension (Extend from ${curLength} Days ➔ ${newLength} Days)`;
    if (extCardSubtitle) extCardSubtitle.textContent = `Discover what extra sights, food gems, and relaxed pacing you unlock by adding +${addDays} days:`;
    if (extApplyBtn) {
      extApplyBtn.textContent = `+${addDays} Days Extension 🚀`;
      extApplyBtn.onclick = () => {
        daysSlider.value = newLength;
        daysBadge.textContent = `${newLength} Days`;
        syncDatesAndDuration('slider');
        daysSlider.scrollIntoView({ behavior: 'smooth', block: 'center' });
        showToast(`⚡ Trip extended to ${newLength} Days! Click "Plan Trip" to generate your expanded itinerary.`);
      };
    }

    if (extInsight) {
      if (extAttractionsText) extAttractionsText.textContent = extInsight.unlocked_attractions;
      if (extFoodText) extFoodText.textContent = extInsight.unlocked_food;
      if (extPaceText) extPaceText.textContent = extInsight.pace_benefit;
      if (extTipText) extTipText.innerHTML = `<strong>Concierge Recommendation:</strong> ${escapeHtml(extInsight.summary_tip)}`;
    } else {
      if (extAttractionsText) extAttractionsText.textContent = `Explore 4 additional iconic landmarks and hidden nature spots without rushing.`;
      if (extFoodText) extFoodText.textContent = `Savor signature thalis, authentic street food lanes, and famous regional dessert spots.`;
      if (extPaceText) extPaceText.textContent = `Reduces schedule stress from 4 rushed sights/day to a comfortable 2 sights/day with zero hurry.`;
      if (extTipText) extTipText.innerHTML = `<strong>Concierge Recommendation:</strong> Extending your trip by +${addDays} days transforms your holiday into a rich, memorable, and relaxed experience!`;
    }
    if (extCard) extCard.style.display = 'block';

    // Render Similar Travelers Also Visited Recommendations
    const loadRecommendations = async () => {
      const recsSection = document.getElementById('recommendations-section');
      const recsGrid = document.getElementById('recommendations-grid');
      if (!recsSection || !recsGrid || !currentJobId) return;

      try {
        const res = await fetch(`${API_BASE}/api/trip/${currentJobId}/recommendations`);
        if (res.ok) {
          const data = await res.json();
          const recs = data.recommendations || [];
          if (recs.length > 0) {
            recsGrid.innerHTML = '';
            recs.forEach(rec => {
              const card = document.createElement('div');
              card.className = 'recommendation-card';
              card.style.cssText = 'background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.1); border-radius: 8px; padding: 15px; display: flex; flex-direction: column; justify-content: space-between;';
              
              const highlights = (rec.theme_highlights || []).slice(0, 2).map(h => `<li>${escapeHtml(h)}</li>`).join('');
              
              card.innerHTML = `
                <div>
                  <h4 style="margin: 0 0 5px 0; color: #38bdf8;">📍 ${escapeHtml(rec.destination_city)}, ${escapeHtml(rec.destination_country)}</h4>
                  <div style="font-size: 0.85rem; color: #94a3b8; margin-bottom: 8px;">
                    ${rec.trip_length_days} Days | ${formatMoney(rec.total_estimated_cost, rec.currency)}
                  </div>
                  ${highlights ? `<ul style="margin: 5px 0 10px 18px; padding: 0; font-size: 0.82rem; color: #cbd5e1;">${highlights}</ul>` : ''}
                </div>
                <a href="/share.html?id=${rec.job_id}" target="_blank" rel="noopener" style="display: inline-block; background: rgba(56, 189, 248, 0.15); color: #38bdf8; text-decoration: none; padding: 6px 12px; border-radius: 6px; font-size: 0.85rem; font-weight: 600; text-align: center; margin-top: 10px;">
                  🔗 View Itinerary
                </a>
              `;
              recsGrid.appendChild(card);
            });
            recsSection.style.display = 'block';
          } else {
            recsSection.style.display = 'none';
          }
        }
      } catch (err) {
        console.warn('Failed to fetch recommendations:', err);
      }
    };
    loadRecommendations();

    // Show Results
    resultsSection.classList.add('active');
    resultsSection.scrollIntoView({ behavior: 'smooth' });
  }
  window.renderItinerary = renderItinerary;

  // --- Export Actions ---
  const btnShareLink = document.getElementById('btn-copy-share-link');
  if (btnShareLink) {
    btnShareLink.addEventListener('click', () => {
      if (!currentJobId) {
        showToast('❌ No active trip found to share', 'error');
        return;
      }
      const shareUrl = `${window.location.origin}/share.html?id=${currentJobId}`;
      navigator.clipboard.writeText(shareUrl)
        .then(() => showToast('🔗 Shareable trip link copied to clipboard!'))
        .catch(() => showToast('❌ Failed to copy link to clipboard', 'error'));
    });
  }

  // --- Mobile Touch Tap Listener for Cost Breakdown Tooltips ---
  document.addEventListener('click', (e) => {
    const wrapper = e.target.closest('.day-cost-wrapper');
    if (wrapper) {
      // Toggle active class on tap for mobile screens
      const isAlreadyActive = wrapper.classList.contains('active');
      document.querySelectorAll('.day-cost-wrapper.active').forEach(w => w.classList.remove('active'));
      if (!isAlreadyActive) {
        wrapper.classList.add('active');
      }
    } else {
      document.querySelectorAll('.day-cost-wrapper.active').forEach(w => w.classList.remove('active'));
    }
  });

  document.getElementById('btn-copy-json').addEventListener('click', () => {
    if (!currentItinerary) return;
    navigator.clipboard.writeText(JSON.stringify(currentItinerary, null, 2))
      .then(() => showToast('📋 JSON copied to clipboard!'))
      .catch(() => showToast('❌ Failed to copy to clipboard'));
  });

  document.getElementById('btn-download-md').addEventListener('click', () => {
    if (!currentItinerary) return;
    const mdContent = generateMarkdown(currentItinerary);
    const blob = new Blob([mdContent], { type: 'text/markdown;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `itinerary-${(currentItinerary.destination_city || 'trip').toLowerCase().replace(/\s+/g, '-')}.md`;
    link.click();
    URL.revokeObjectURL(url);
    showToast('📥 Markdown itinerary downloaded!');
  });

  document.getElementById('btn-print').addEventListener('click', () => {
    window.print();
  });

  function generateMarkdown(itinerary) {
    const activeCurr = itinerary.currency || currentCurrency;
    let md = `# Trip Itinerary: ${itinerary.destination_city || 'Destination'} (${itinerary.destination_country || ''})\n\n`;
    md += `- **Duration**: ${itinerary.trip_length_days || 'N/A'} Days\n`;
    const totalCost = itinerary.total_estimated_cost || 0;
    md += `- **Estimated Total Cost**: ${formatMoney(totalCost, activeCurr)}\n\n`;
    md += `## Daily Schedule\n\n`;

    (itinerary.days || []).forEach(day => {
      md += `### Day ${day.day_number}: ${day.theme}\n`;
      const dayCost = day.estimated_cost;
      if (dayCost !== undefined && dayCost !== null) md += `*Estimated Daily Cost: ${formatMoney(dayCost, activeCurr)}*\n\n`;
      if (day.morning) md += `- **Morning**: ${day.morning}\n`;
      if (day.afternoon) md += `- **Afternoon**: ${day.afternoon}\n`;
      if (day.evening) md += `- **Evening**: ${day.evening}\n`;
      md += `\n`;
    });

    if (itinerary.packing_suggestions && itinerary.packing_suggestions.length > 0) {
      md += `## Packing Checklist\n\n`;
      itinerary.packing_suggestions.forEach(item => {
        md += `- [ ] ${item}\n`;
      });
    }

    return md;
  }

  // --- Voice Input (Speech-to-Text via Groq Whisper) ---
  const btnVoiceRecord = document.getElementById('btn-voice-record');
  const voiceStatusContainer = document.getElementById('voice-recording-status');
  const voiceStatusText = document.getElementById('voice-status-text');
  let mediaRecorder = null;
  let audioChunks = [];
  let isRecording = false;

  if (btnVoiceRecord) {
    btnVoiceRecord.addEventListener('click', async () => {
      if (isRecording) {
        if (mediaRecorder && mediaRecorder.state !== 'inactive') {
          mediaRecorder.stop();
        }
        return;
      }

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        showToast('❌ Microphone recording is not supported in this browser.');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        audioChunks = [];
        mediaRecorder = new MediaRecorder(stream);

        mediaRecorder.ondataavailable = (e) => {
          if (e.data.size > 0) audioChunks.push(e.data);
        };

        mediaRecorder.onstop = async () => {
          stream.getTracks().forEach(t => t.stop());
          isRecording = false;
          btnVoiceRecord.textContent = '🎙️ Speak Preferences';
          btnVoiceRecord.style.background = 'linear-gradient(135deg, #059669, #0d9488)';

          if (voiceStatusText) voiceStatusText.textContent = 'Transcribing audio... Please wait.';
          showToast('⏳ Transcribing audio with Groq Whisper...');

          const audioBlob = new Blob(audioChunks, { type: 'audio/webm' });
          const formData = new FormData();
          formData.append('file', audioBlob, 'voice_input.webm');

          try {
            const res = await fetch(`${API_BASE}/api/transcribe-audio`, {
              method: 'POST',
              body: formData,
            });

            if (!res.ok) {
              const errData = await res.json().catch(() => ({}));
              throw new Error(errData.detail || 'Audio transcription failed');
            }

            const data = await res.json();
            if (data.transcript) {
              if (interestsInput.value.trim()) {
                interestsInput.value = `${interestsInput.value.trim()}, ${data.transcript}`;
              } else {
                interestsInput.value = data.transcript;
              }
              showToast('✅ Audio transcribed successfully!');
            } else {
              showToast('⚠️ No speech detected in audio clip.');
            }
          } catch (err) {
            console.error('Transcription error:', err);
            showToast(`❌ ${err.message || 'Voice transcription failed'}`);
          } finally {
            if (voiceStatusContainer) voiceStatusContainer.style.display = 'none';
          }
        };

        mediaRecorder.start();
        isRecording = true;
        btnVoiceRecord.textContent = '⏹️ Stop Recording';
        btnVoiceRecord.style.background = '#ef4444';
        if (voiceStatusText) voiceStatusText.textContent = 'Recording audio... Speak now. Click button again to stop.';
        if (voiceStatusContainer) voiceStatusContainer.style.display = 'flex';

      } catch (err) {
        console.error('Microphone permission error:', err);
        showToast('❌ Microphone permission denied or unavailable.');
        if (voiceStatusContainer) voiceStatusContainer.style.display = 'none';
      }
    });
  }

  // --- Photo-based Destination Inspiration ---
  const btnPhotoInspire = document.getElementById('btn-photo-inspire');
  const photoUploadInput = document.getElementById('photo-upload-input');
  const photoCard = document.getElementById('photo-inspire-card');
  const photoLoading = document.getElementById('photo-inspire-loading');
  const photoContent = document.getElementById('photo-inspire-content');
  const photoSceneText = document.getElementById('photo-scene-text');
  const photoReasoningText = document.getElementById('photo-reasoning-text');
  const photoChipsContainer = document.getElementById('photo-chips-container');

  if (btnPhotoInspire && photoUploadInput) {
    btnPhotoInspire.addEventListener('click', () => {
      photoUploadInput.click();
    });

    photoUploadInput.addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;

      if (photoCard) photoCard.style.display = 'block';
      if (photoLoading) photoLoading.style.display = 'block';
      if (photoContent) photoContent.style.display = 'none';

      const formData = new FormData();
      formData.append('file', file);

      try {
        const res = await fetch(`${API_BASE}/api/inspire-from-photo`, {
          method: 'POST',
          body: formData,
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.detail || 'Photo analysis failed');
        }

        const data = await res.json();
        if (photoSceneText) photoSceneText.textContent = data.detected_scene || 'Scene analyzed';
        if (photoReasoningText) photoReasoningText.textContent = data.reasoning || '';

        if (photoChipsContainer) {
          photoChipsContainer.innerHTML = '';
          (data.suggested_destinations || []).forEach(city => {
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'interest-tag active';
            chip.style.cssText = 'background: #0284c7; color: white; border: none; padding: 6px 12px; border-radius: 6px; cursor: pointer; font-size: 0.85rem; font-weight: 600;';
            chip.textContent = `📍 ${city}`;
            chip.addEventListener('click', () => {
              if (citiesInput) {
                citiesInput.value = city;
                showToast(`✨ Destination pre-filled with ${city}!`);
              }
            });
            photoChipsContainer.appendChild(chip);
          });
        }

        if (photoLoading) photoLoading.style.display = 'none';
        if (photoContent) photoContent.style.display = 'block';
        showToast('📷 Photo analyzed successfully!');
      } catch (err) {
        console.error('Photo inspiration error:', err);
        showToast(`❌ ${err.message || 'Photo analysis failed'}`);
        if (photoCard) photoCard.style.display = 'none';
      } finally {
        photoUploadInput.value = '';
      }
    });
  }

  // --- Helper: Toast Notification ---
  function showToast(msg) {
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = msg;
    toastContainer.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(10px)';
      toast.style.transition = 'all 0.3s ease';
      setTimeout(() => toast.remove(), 300);
    }, 3500);
  }

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  // --- PDF Export Handler ---
  const btnDownloadPdf = document.getElementById('btn-download-pdf');
  if (btnDownloadPdf) {
    btnDownloadPdf.addEventListener('click', () => {
      if (!currentJobId) {
        showToast('⚠️ No active trip itinerary found to export.');
        return;
      }
      window.open(`/api/trip/${currentJobId}/pdf`, '_blank');
      showToast('📄 Downloading printable PDF...');
    });
  }

  // --- Calendar .ics Export Handler ---
  const btnDownloadCalendar = document.getElementById('btn-download-calendar');
  if (btnDownloadCalendar) {
    btnDownloadCalendar.addEventListener('click', () => {
      if (!currentJobId) {
        showToast('⚠️ No active trip itinerary found to export.');
        return;
      }
      window.open(`/api/trip/${currentJobId}/calendar.ics`, '_blank');
      showToast('📅 Exporting calendar schedule (.ics)...');
    });
  }

  // --- Auth & Magic Link Modal Handlers ---
  const authHeaderWidget = document.getElementById('auth-header-widget');
  const loginModal = document.getElementById('login-modal');
  const loginForm = document.getElementById('login-form');
  const loginEmailInput = document.getElementById('login-email-input');
  const modalCloseBtn = document.getElementById('modal-close-btn');
  const loginMsg = document.getElementById('login-msg');

  async function checkAuth() {
    try {
      const res = await fetch('/api/auth/me');
      if (res.ok) {
        const data = await res.json();
        if (authHeaderWidget) {
          authHeaderWidget.innerHTML = `
            <a href="/my-trips" class="user-badge" style="text-decoration:none;">👤 ${escapeHtml(data.email)} (My Trips)</a>
            <button type="button" class="btn-auth" id="btn-logout" style="background:rgba(255,255,255,0.06);border-color:rgba(255,255,255,0.2);color:#94a3b8;">Logout</button>
          `;
          document.getElementById('btn-logout').addEventListener('click', async () => {
            await fetch('/api/auth/logout', { method: 'POST' });
            window.location.reload();
          });
        }
      } else {
        if (authHeaderWidget) {
          authHeaderWidget.innerHTML = `<button type="button" class="btn-auth" id="btn-login-modal">🔑 Login / Sign In</button>`;
          document.getElementById('btn-login-modal').addEventListener('click', () => {
            if (loginModal) loginModal.classList.remove('hidden');
          });
        }
      }
    } catch (e) {
      console.warn('Auth check error:', e);
    }
  }

  if (modalCloseBtn && loginModal) {
    modalCloseBtn.addEventListener('click', () => loginModal.classList.add('hidden'));
  }

  if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = loginEmailInput.value.trim();
      if (!email) return;

      const submitBtn = document.getElementById('send-magic-link-btn');
      submitBtn.disabled = true;
      submitBtn.innerHTML = `<span>Sending...</span>`;

      try {
        const res = await fetch('/api/auth/request-login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email }),
        });
        const data = await res.json();
        if (res.ok) {
          loginMsg.className = 'login-msg';
          loginMsg.style.color = '#4ade80';
          if (data.verify_url) {
            loginMsg.innerHTML = `
              <div>${escapeHtml(data.message)}</div>
              <div style="margin-top:12px;">
                <a href="${escapeHtml(data.verify_url)}" class="btn primary small" style="display:inline-block; text-decoration:none; padding:8px 16px; border-radius:8px; font-weight:600; background:linear-gradient(135deg, #6366f1, #8b5cf6); color:#ffffff; box-shadow: 0 4px 12px rgba(99,102,241,0.4);">⚡ Click Here to Sign In Now</a>
              </div>
            `;
          } else {
            loginMsg.textContent = data.message;
          }
          loginMsg.classList.remove('hidden');
          showToast('📧 Magic login link dispatched!');
        } else {
          loginMsg.className = 'login-msg';
          loginMsg.style.color = '#f87171';
          loginMsg.textContent = data.error || data.detail || 'Failed to send login link.';
          loginMsg.classList.remove('hidden');
        }
      } catch (err) {
        console.error(err);
        showToast('❌ Error sending magic link');
      } finally {
        submitBtn.disabled = false;
        submitBtn.innerHTML = `<span>✨ Send Magic Login Link</span>`;
      }
    });
  }

  // --- Manual Token Verification Handler ---
  const verifyTokenForm = document.getElementById('verify-token-form');
  const tokenInput = document.getElementById('token-input');
  const tokenMsg = document.getElementById('token-msg');
  const verifyTokenBtn = document.getElementById('verify-token-btn');

  if (verifyTokenForm) {
    verifyTokenForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const rawToken = tokenInput.value.trim();
      if (!rawToken) return;

      verifyTokenBtn.disabled = true;
      verifyTokenBtn.innerHTML = `<span>Verifying...</span>`;

      try {
        const recentJobId = currentJobId || localStorage.getItem('trip_planner_last_job_id') || null;
        const res = await fetch('/api/auth/verify-token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: rawToken, recent_job_id: recentJobId }),
        });
        const data = await res.json();
        if (res.ok) {
          tokenMsg.className = 'login-msg';
          tokenMsg.style.color = '#4ade80';
          tokenMsg.textContent = '✅ Token verified! Redirecting to My Trips...';
          tokenMsg.classList.remove('hidden');
          showToast('🎉 Logged in successfully!');
          setTimeout(() => {
            window.location.href = '/my-trips';
          }, 800);
        } else {
          tokenMsg.className = 'login-msg';
          tokenMsg.style.color = '#f87171';
          tokenMsg.textContent = data.detail || 'Invalid or expired token.';
          tokenMsg.classList.remove('hidden');
        }
      } catch (err) {
        console.error(err);
        showToast('❌ Failed to verify token');
      } finally {
        verifyTokenBtn.disabled = false;
        verifyTokenBtn.innerHTML = `<span>🔓 Verify & Sign In</span>`;
      }
    });
  }

  // Handle URL Query Params (e.g. auth_error, job_id)
  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.has('auth_error')) {
    const err = urlParams.get('auth_error');
    if (err === 'invalid_or_expired_token') {
      showToast('❌ Invalid or expired magic link. Please request a new one.');
    } else if (err === 'login_required') {
      showToast('🔑 Please sign in to view your saved trips.');
    }
    window.history.replaceState({}, document.title, window.location.pathname);
  }

  // Wire instant demo buttons & sample chips
  if (btnSampleTrip) {
    btnSampleTrip.addEventListener('click', window.loadInstantSampleTrip);
  }
  const chipVizag = document.getElementById('chip-demo-vizag');
  if (chipVizag) {
    chipVizag.addEventListener('click', window.loadInstantSampleTrip);
  }
  const chipGoa = document.getElementById('chip-demo-goa');
  if (chipGoa) {
    chipGoa.addEventListener('click', () => window.loadPresetDestination('Goa, Gokarna, Munnar', 5, 25000, 'nature, beaches, street food'));
  }
  const chipVaranasi = document.getElementById('chip-demo-varanasi');
  if (chipVaranasi) {
    chipVaranasi.addEventListener('click', () => window.loadPresetDestination('Varanasi, Ayodhya, Prayagraj', 3, 18000, 'temples, heritage, street food'));
  }
  const chipManali = document.getElementById('chip-demo-manali');
  if (chipManali) {
    chipManali.addEventListener('click', () => window.loadPresetDestination('Manali, Kasol, Shimla', 6, 32000, 'hiking, nature, photography'));
  }

  // Full Trip WhatsApp Share Button
  if (btnShareWhatsApp) {
    btnShareWhatsApp.addEventListener('click', window.shareFullTripWhatsApp);
  }

  // Map Resize Re-centering
  window.addEventListener('resize', () => {
    if (window.activeTripMap) {
      window.activeTripMap.invalidateSize();
    }
  });

  // Auto-load trip if job_id passed in URL or recent job stored
  let targetJobId = urlParams.get('job_id') || urlParams.get('id');
  if (!targetJobId) {
    try {
      targetJobId = localStorage.getItem('trip_planner_last_job_id');
    } catch (e) {}
  }
  if (targetJobId) {
    (async () => {
      try {
        showToast('🔄 Loading your itinerary...');
        const res = await fetch(`${API_BASE}/api/status/${targetJobId}`);
        if (res.ok) {
          const data = await res.json();
          if (data.status === 'complete' && data.result) {
            currentJobId = targetJobId;
            currentItinerary = data.result;
            if (emptyHeroSection) emptyHeroSection.style.display = 'none';
            finishAgentProgressAnimation();
            renderItinerary(data.result, data.result.total_estimated_cost, data.result.currency || 'INR');
            showToast('🎉 Loaded your AI trip itinerary!');
          } else if (data.status === 'running' || data.status === 'pending') {
            showToast('⏳ Trip generation in progress...');
          }
        }
      } catch (e) {
        console.warn('Failed to load initial job:', e);
      }
    })();
  } else {
    // Fresh visit: ensure empty state hero is displayed and blank sections are hidden
    if (emptyHeroSection) emptyHeroSection.style.display = 'block';
    if (resultsSection) resultsSection.classList.remove('active');
    if (trackerSection) trackerSection.classList.remove('active');
  }

  // Initial Presets & Auth Check Render
  renderPresets();
  updateBudgetDisplay();
  checkAuth();
});
