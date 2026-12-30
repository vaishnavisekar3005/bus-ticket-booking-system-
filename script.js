/* ==========================================================================
   Bus Ticket Booking System — Application Logic (Vanilla JavaScript)
   Follows SRS v1.0 strictly:
   - Local Storage persistence under key "busBookings"
   - No innerHTML (all dynamic content created with textContent)
   - Local date/time calculations (never UTC)
   - Safe error recovery for corrupted or unavailable storage
   ========================================================================== */

(function () {
  "use strict";

  /* ------------------------------------------------------------------------
     1. Constants (defined once per SRS 5.1)
     ------------------------------------------------------------------------ */
  const CITIES = [
    "Chennai",
    "Bengaluru",
    "Coimbatore",
    "Madurai",
    "Trichy",
    "Salem"
  ];

  const CITY_CODES = {
    Chennai: "CHE",
    Bengaluru: "BLR",
    Coimbatore: "CBE",
    Madurai: "MDU",
    Trichy: "TRY",
    Salem: "SAL"
  };

  const MAX_SEATS_PER_BOOKING = 6;
  const TOTAL_SEATS = 40;
  const MAX_NAME_LENGTH = 100;
  const MAX_BOOKING_ID_LENGTH = 40;
  const STORAGE_KEY = "busBookings";
  const STORAGE_LOCK_NAME = "busBookings-lock";
  const BOOKING_ID_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

  const MESSAGES = {
    MSG_01: "Please select a city.",
    MSG_02: "Source and destination cannot be the same.",
    MSG_03: "Please choose a journey date.",
    MSG_04: "Journey date cannot be in the past.",
    MSG_05: "No buses found. Try another date.",
    MSG_06: "You can select up to 6 seats.",
    MSG_07: "Please select at least one seat.",
    MSG_08: "Please enter the passenger\u2019s name.",
    MSG_09: "Enter an age from 1 to 120.",
    MSG_10: "Please select a gender.",
    MSG_11: "Enter a valid 10-digit mobile number.",
    MSG_12: "Some seats were just booked. Please choose again.",
    MSG_13: "This bus has already departed.",
    MSG_14: "Your booking could not be saved.",
    MSG_15: "Cancel this booking? The seats will be released.",
    MSG_16: "No bookings yet."
  };

  const BUS_SLOTS = [
    { slot: 1, name: "Blue Line Express", departureTime: "06:30" },
    { slot: 2, name: "Southern Star Travels", departureTime: "14:00" },
    { slot: 3, name: "Night Rider Sleeper", departureTime: "22:00" }
  ];

  const ROUTE_DEFINITIONS = [
    { code: "01", from: "Chennai", to: "Bengaluru", durationMin: 390, fares: [550, 600, 700] },
    { code: "02", from: "Chennai", to: "Coimbatore", durationMin: 510, fares: [700, 750, 900] },
    { code: "03", from: "Chennai", to: "Madurai", durationMin: 480, fares: [650, 700, 850] },
    { code: "04", from: "Chennai", to: "Trichy", durationMin: 360, fares: [450, 500, 620] },
    { code: "05", from: "Chennai", to: "Salem", durationMin: 360, fares: [450, 500, 600] },
    { code: "06", from: "Bengaluru", to: "Coimbatore", durationMin: 420, fares: [600, 650, 800] },
    { code: "07", from: "Bengaluru", to: "Madurai", durationMin: 480, fares: [700, 750, 900] },
    { code: "08", from: "Bengaluru", to: "Trichy", durationMin: 390, fares: [500, 550, 680] },
    { code: "09", from: "Bengaluru", to: "Salem", durationMin: 240, fares: [350, 380, 480] },
    { code: "10", from: "Coimbatore", to: "Madurai", durationMin: 270, fares: [300, 330, 420] },
    { code: "11", from: "Coimbatore", to: "Trichy", durationMin: 270, fares: [300, 330, 420] },
    { code: "12", from: "Coimbatore", to: "Salem", durationMin: 210, fares: [250, 280, 350] },
    { code: "13", from: "Madurai", to: "Trichy", durationMin: 150, fares: [180, 200, 260] },
    { code: "14", from: "Madurai", to: "Salem", durationMin: 270, fares: [320, 350, 440] },
    { code: "15", from: "Trichy", to: "Salem", durationMin: 180, fares: [200, 230, 290] }
  ];

  const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const GENDERS = ["Female", "Male", "Other"];

  /* ------------------------------------------------------------------------
     2. Sample Bus Data Generation (30 directed routes × 3 buses = 90 buses)
     ------------------------------------------------------------------------ */
  function calculateArrival(departureTime, durationMin) {
    const parts = departureTime.split(":");
    const startMinutes = Number(parts[0]) * 60 + Number(parts[1]);
    const totalMinutes = startMinutes + durationMin;
    const isNextDay = totalMinutes >= 1440;
    const normalized = totalMinutes % 1440;
    const hh = String(Math.floor(normalized / 60)).padStart(2, "0");
    const mm = String(normalized % 60).padStart(2, "0");
    return { arrivalTime: hh + ":" + mm, isNextDay: isNextDay };
  }

  function buildBusCatalog() {
    const buses = [];
    ROUTE_DEFINITIONS.forEach(function (route) {
      const directions = [
        { source: route.from, destination: route.to, numberBase: 0 },
        { source: route.to, destination: route.from, numberBase: 50 }
      ];

      directions.forEach(function (dir) {
        BUS_SLOTS.forEach(function (slotInfo, idx) {
          const arrival = calculateArrival(slotInfo.departureTime, route.durationMin);
          const seq = String(dir.numberBase + slotInfo.slot).padStart(2, "0");
          buses.push({
            busId: CITY_CODES[dir.source] + "-" + CITY_CODES[dir.destination] + "-" + slotInfo.slot,
            name: slotInfo.name,
            number: "TN-" + route.code + seq,
            source: dir.source,
            destination: dir.destination,
            departureTime: slotInfo.departureTime,
            arrivalTime: arrival.arrivalTime,
            isNextDay: arrival.isNextDay,
            price: route.fares[idx]
          });
        });
      });
    });
    return buses;
  }

  const BUS_CATALOG = buildBusCatalog();

  /* ------------------------------------------------------------------------
     3. Application State
     ------------------------------------------------------------------------ */
  const state = {
    currentScreen: "home",
    search: {
      source: "",
      destination: "",
      journeyDate: ""
    },
    selectedBus: null,
    selectedSeats: [],
    passengerDraft: {},
    mobileDraft: "",
    lastConfirmedBooking: null,
    bookingsTab: "upcoming",
    pendingCancelId: null,
    lastFocusedElement: null,
    isProcessingStorage: false
  };

  /* ------------------------------------------------------------------------
     4. DOM References
     ------------------------------------------------------------------------ */
  const dom = {
    navHome: document.getElementById("nav-home"),
    navBookings: document.getElementById("nav-bookings"),
    brandLink: document.getElementById("brand-link"),
    stepNav: document.getElementById("step-nav"),
    stepItems: Array.from(document.querySelectorAll(".step-item")),

    sections: {
      home: document.getElementById("section-home"),
      results: document.getElementById("section-results"),
      seats: document.getElementById("section-seats"),
      passenger: document.getElementById("section-passenger"),
      confirmation: document.getElementById("section-confirmation"),
      bookings: document.getElementById("section-bookings")
    },

    // Home
    searchForm: document.getElementById("search-form"),
    sourceSelect: document.getElementById("source-select"),
    destinationSelect: document.getElementById("destination-select"),
    journeyDateInput: document.getElementById("journey-date"),
    sourceError: document.getElementById("source-error"),
    destinationError: document.getElementById("destination-error"),
    dateError: document.getElementById("date-error"),

    // Results
    backToHome: document.getElementById("back-to-home"),
    resultsSummary: document.getElementById("results-summary"),
    resultsAlert: document.getElementById("results-alert"),
    busList: document.getElementById("bus-list"),

    // Seats
    backToResults: document.getElementById("back-to-results"),
    seatsTripSummary: document.getElementById("seats-trip-summary"),
    seatsAlert: document.getElementById("seats-alert"),
    seatGrid: document.getElementById("seat-grid"),
    selectedSeatsText: document.getElementById("selected-seats-text"),
    selectedTotalText: document.getElementById("selected-total-text"),
    continueToPassenger: document.getElementById("continue-to-passenger"),

    // Passenger
    backToSeats: document.getElementById("back-to-seats"),
    passengerSummary: document.getElementById("passenger-summary"),
    passengerAlert: document.getElementById("passenger-alert"),
    passengerForm: document.getElementById("passenger-form"),
    passengerGroups: document.getElementById("passenger-groups"),
    mobileInput: document.getElementById("mobile-input"),
    mobileError: document.getElementById("mobile-error"),

    // Confirmation
    confirmationTicket: document.getElementById("confirmation-ticket"),
    viewMyBookingsBtn: document.getElementById("view-my-bookings-btn"),
    bookAnotherBtn: document.getElementById("book-another-btn"),

    // My Bookings
    bookingsAlert: document.getElementById("bookings-alert"),
    tabUpcoming: document.getElementById("tab-upcoming"),
    tabHistory: document.getElementById("tab-history"),
    panelUpcoming: document.getElementById("panel-upcoming"),
    panelHistory: document.getElementById("panel-history"),
    upcomingList: document.getElementById("upcoming-list"),
    historyList: document.getElementById("history-list"),

    // Modals
    detailsModal: document.getElementById("details-modal"),
    detailsModalBody: document.getElementById("details-modal-body"),
    detailsModalClose: document.getElementById("details-modal-close"),
    detailsModalOk: document.getElementById("details-modal-ok"),

    cancelModal: document.getElementById("cancel-modal"),
    cancelModalSummary: document.getElementById("cancel-modal-summary"),
    cancelModalClose: document.getElementById("cancel-modal-close"),
    cancelDismissBtn: document.getElementById("cancel-dismiss-btn"),
    cancelConfirmBtn: document.getElementById("cancel-confirm-btn")
  };

  /* ------------------------------------------------------------------------
     5. Date, Time & Formatting Helpers (strictly local time, never UTC)
     ------------------------------------------------------------------------ */
  function getTodayLocalString() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    return year + "-" + month + "-" + day;
  }

  function getNowLocalIsoString() {
    const now = new Date();
    const datePart = getTodayLocalString();
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    const ss = String(now.getSeconds()).padStart(2, "0");
    return datePart + "T" + hh + ":" + mm + ":" + ss;
  }

  function isValidDateString(dateStr) {
    if (typeof dateStr !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      return false;
    }
    const parts = dateStr.split("-").map(Number);
    const check = new Date(parts[0], parts[1] - 1, parts[2]);
    return (
      check.getFullYear() === parts[0] &&
      check.getMonth() === parts[1] - 1 &&
      check.getDate() === parts[2]
    );
  }

  function isValidTimeString(timeStr) {
    if (typeof timeStr !== "string" || !/^\d{2}:\d{2}$/.test(timeStr)) {
      return false;
    }
    const parts = timeStr.split(":").map(Number);
    return parts[0] >= 0 && parts[0] <= 23 && parts[1] >= 0 && parts[1] <= 59;
  }

  function getDepartureDateTime(journeyDate, departureTime) {
    const dParts = journeyDate.split("-").map(Number);
    const tParts = departureTime.split(":").map(Number);
    return new Date(dParts[0], dParts[1] - 1, dParts[2], tParts[0], tParts[1], 0, 0);
  }

  function hasBusDeparted(journeyDate, departureTime) {
    if (!isValidDateString(journeyDate) || !isValidTimeString(departureTime)) {
      return true;
    }
    const departure = getDepartureDateTime(journeyDate, departureTime);
    return departure.getTime() <= Date.now();
  }

  function formatDisplayDate(dateStr) {
    if (!isValidDateString(dateStr)) {
      return dateStr;
    }
    const parts = dateStr.split("-").map(Number);
    return String(parts[2]).padStart(2, "0") + " " + MONTH_NAMES[parts[1] - 1] + " " + parts[0];
  }

  function formatCurrency(amount) {
    return "\u20B9" + Number(amount).toLocaleString("en-IN");
  }

  /* ------------------------------------------------------------------------
     6. Safe DOM Helper (never uses innerHTML)
     ------------------------------------------------------------------------ */
  function createEl(tag, className, text) {
    const el = document.createElement(tag);
    if (className) {
      el.className = className;
    }
    if (text !== undefined && text !== null) {
      el.textContent = String(text);
    }
    return el;
  }

  function clearChildren(container) {
    while (container.firstChild) {
      container.removeChild(container.firstChild);
    }
  }

  function createCheckSvg() {
    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "24");
    svg.setAttribute("height", "24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2.2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");

    const circle = document.createElementNS(svgNS, "circle");
    circle.setAttribute("cx", "12");
    circle.setAttribute("cy", "12");
    circle.setAttribute("r", "10");

    const path = document.createElementNS(svgNS, "path");
    path.setAttribute("d", "m9 12 2 2 4-4");

    svg.appendChild(circle);
    svg.appendChild(path);
    return svg;
  }

  function showAlert(element, message, variant) {
    if (!message) {
      element.textContent = "";
      element.hidden = true;
      return;
    }
    element.classList.remove("alert-danger", "alert-success");
    if (variant === "success") {
      element.classList.add("alert-success");
    } else {
      element.classList.add("alert-danger");
    }
    element.textContent = message;
    element.hidden = false;
  }

  function setFieldError(inputEl, errorEl, message) {
    if (message) {
      errorEl.textContent = message;
      errorEl.hidden = false;
      inputEl.setAttribute("aria-invalid", "true");
    } else {
      errorEl.textContent = "";
      errorEl.hidden = true;
      inputEl.removeAttribute("aria-invalid");
    }
  }

  /* ------------------------------------------------------------------------
     7. Local Storage Access & Record Validation (FR-28 to FR-30, NFR-05)
     ------------------------------------------------------------------------ */
  function isValidPassengerRecord(pax, allowedSeats) {
    if (!pax || typeof pax !== "object" || Array.isArray(pax)) {
      return false;
    }
    if (!Number.isInteger(pax.seat) || !allowedSeats.has(pax.seat)) {
      return false;
    }
    if (typeof pax.name !== "string") {
      return false;
    }
    const trimmedName = pax.name.trim();
    if (!trimmedName || trimmedName.length > MAX_NAME_LENGTH) {
      return false;
    }
    if (!Number.isInteger(pax.age) || pax.age < 1 || pax.age > 120) {
      return false;
    }
    if (GENDERS.indexOf(pax.gender) === -1) {
      return false;
    }
    return true;
  }

  function findCatalogBus(busId, source, destination) {
    return BUS_CATALOG.find(function (bus) {
      return bus.busId === busId && bus.source === source && bus.destination === destination;
    }) || null;
  }

  function isValidBookingRecord(record) {
    if (!record || typeof record !== "object" || Array.isArray(record)) {
      return false;
    }
    if (
      typeof record.bookingId !== "string" ||
      !record.bookingId.trim() ||
      record.bookingId.trim().length > MAX_BOOKING_ID_LENGTH
    ) {
      return false;
    }
    if (typeof record.busId !== "string" || !record.busId.trim()) {
      return false;
    }
    if (typeof record.source !== "string" || CITIES.indexOf(record.source) === -1) {
      return false;
    }
    if (typeof record.destination !== "string" || CITIES.indexOf(record.destination) === -1) {
      return false;
    }
    if (record.source === record.destination) {
      return false;
    }
    if (!findCatalogBus(record.busId, record.source, record.destination)) {
      return false;
    }
    if (!isValidDateString(record.journeyDate) || !isValidTimeString(record.departureTime)) {
      return false;
    }
    if (
      !Array.isArray(record.seats) ||
      record.seats.length === 0 ||
      record.seats.length > MAX_SEATS_PER_BOOKING
    ) {
      return false;
    }
    const seatSet = new Set();
    for (let i = 0; i < record.seats.length; i += 1) {
      const seat = record.seats[i];
      if (!Number.isInteger(seat) || seat < 1 || seat > TOTAL_SEATS || seatSet.has(seat)) {
        return false;
      }
      seatSet.add(seat);
    }
    if (!Array.isArray(record.passengers) || record.passengers.length !== record.seats.length) {
      return false;
    }
    const passengerSeatSet = new Set();
    for (let j = 0; j < record.passengers.length; j += 1) {
      const pax = record.passengers[j];
      if (!isValidPassengerRecord(pax, seatSet) || passengerSeatSet.has(pax.seat)) {
        return false;
      }
      passengerSeatSet.add(pax.seat);
    }
    if (record.status !== "Confirmed" && record.status !== "Cancelled") {
      return false;
    }
    if (typeof record.totalPrice !== "number" || !Number.isFinite(record.totalPrice) || record.totalPrice < 0) {
      return false;
    }
    if (record.price !== undefined) {
      if (
        typeof record.price !== "number" ||
        !Number.isFinite(record.price) ||
        record.price < 0 ||
        record.totalPrice !== record.price * record.seats.length
      ) {
        return false;
      }
    }
    if (typeof record.mobile !== "string" || !/^[6-9]\d{9}$/.test(record.mobile)) {
      return false;
    }
    return true;
  }

  function loadBookings() {
    let raw = null;
    try {
      raw = window.localStorage.getItem(STORAGE_KEY);
    } catch (err) {
      return [];
    }

    if (!raw) {
      return [];
    }

    let parsed = null;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      return [];
    }

    if (!Array.isArray(parsed)) {
      return [];
    }

    const seenIds = new Set();
    const valid = [];
    parsed.forEach(function (record) {
      if (isValidBookingRecord(record) && !seenIds.has(record.bookingId)) {
        seenIds.add(record.bookingId);
        valid.push(record);
      }
    });
    return valid;
  }

  function saveBookings(bookings) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(bookings));
      return true;
    } catch (err) {
      return false;
    }
  }

  function withStorageLock(taskFn) {
    if (
      window.navigator &&
      window.navigator.locks &&
      typeof window.navigator.locks.request === "function"
    ) {
      return window.navigator.locks.request(STORAGE_LOCK_NAME, function () {
        return taskFn();
      });
    }
    return Promise.resolve().then(taskFn);
  }

  function getBookedSeatsForTrip(bookings, busId, source, destination, journeyDate) {
    const booked = new Set();
    bookings.forEach(function (booking) {
      if (
        booking.status === "Confirmed" &&
        booking.busId === busId &&
        booking.source === source &&
        booking.destination === destination &&
        booking.journeyDate === journeyDate
      ) {
        booking.seats.forEach(function (seat) {
          booked.add(seat);
        });
      }
    });
    return booked;
  }

  function getDisplayStatus(booking) {
    if (booking.status === "Cancelled") {
      return "Cancelled";
    }
    if (hasBusDeparted(booking.journeyDate, booking.departureTime)) {
      return "Completed";
    }
    return "Confirmed";
  }

  function getRandomCharIndex(maxExclusive) {
    if (
      window.crypto &&
      typeof window.crypto.getRandomValues === "function"
    ) {
      const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
      const buf = new Uint32Array(1);
      let value = 0;
      do {
        window.crypto.getRandomValues(buf);
        value = buf[0];
      } while (value >= limit);
      return value % maxExclusive;
    }
    return Math.floor(Math.random() * maxExclusive);
  }

  function generateUniqueBookingId(existingBookings) {
    const usedIds = new Set(
      existingBookings.map(function (b) {
        return b.bookingId;
      })
    );

    let candidate = "";
    do {
      let suffix = "";
      for (let i = 0; i < 6; i += 1) {
        const idx = getRandomCharIndex(BOOKING_ID_CHARS.length);
        suffix += BOOKING_ID_CHARS.charAt(idx);
      }
      candidate = "BUS-" + suffix;
    } while (usedIds.has(candidate));

    return candidate;
  }

  /* ------------------------------------------------------------------------
     8. Navigation & Step Indicator (UC-08)
     ------------------------------------------------------------------------ */
  const SCREEN_STEP_MAP = {
    home: 1,
    results: 2,
    seats: 3,
    passenger: 4,
    confirmation: 5
  };

  function updateStepIndicator(screenName) {
    if (screenName === "bookings") {
      dom.stepNav.hidden = true;
      return;
    }
    dom.stepNav.hidden = false;
    const currentStep = SCREEN_STEP_MAP[screenName] || 1;

    dom.stepItems.forEach(function (item) {
      const stepNum = Number(item.getAttribute("data-step"));
      const btn = item.querySelector(".step-btn");
      item.classList.remove("is-active", "is-done");
      btn.removeAttribute("aria-current");

      if (stepNum === currentStep) {
        item.classList.add("is-active");
        btn.setAttribute("aria-current", "step");
        btn.disabled = true;
      } else if (stepNum < currentStep && currentStep < 5) {
        item.classList.add("is-done");
        btn.disabled = false;
      } else if (stepNum < currentStep && currentStep === 5) {
        item.classList.add("is-done");
        btn.disabled = true;
      } else {
        btn.disabled = true;
      }
    });
  }

  function showScreen(screenName) {
    state.currentScreen = screenName;
    Object.keys(dom.sections).forEach(function (key) {
      dom.sections[key].hidden = key !== screenName;
    });

    const isBookings = screenName === "bookings";
    dom.navHome.classList.toggle("is-active", !isBookings);
    dom.navBookings.classList.toggle("is-active", isBookings);

    if (isBookings) {
      dom.navBookings.setAttribute("aria-current", "page");
      dom.navHome.removeAttribute("aria-current");
    } else {
      dom.navHome.setAttribute("aria-current", "page");
      dom.navBookings.removeAttribute("aria-current");
    }

    updateStepIndicator(screenName);
    window.scrollTo({ top: 0, behavior: "auto" });
  }

  function startNewSearch() {
    state.selectedBus = null;
    state.selectedSeats = [];
    state.passengerDraft = {};
    state.mobileDraft = "";
    state.lastConfirmedBooking = null;
    dom.sourceSelect.value = "";
    dom.destinationSelect.value = "";
    dom.journeyDateInput.value = "";
    dom.journeyDateInput.min = getTodayLocalString();
    setFieldError(dom.sourceSelect, dom.sourceError, "");
    setFieldError(dom.destinationSelect, dom.destinationError, "");
    setFieldError(dom.journeyDateInput, dom.dateError, "");
    showAlert(dom.resultsAlert, "");
    showAlert(dom.seatsAlert, "");
    showAlert(dom.passengerAlert, "");
    showScreen("home");
  }

  /* ------------------------------------------------------------------------
     9. Screen 1: Home / Search (FR-01 to FR-04, UC-01)
     ------------------------------------------------------------------------ */
  function populateCityDropdowns() {
    CITIES.forEach(function (city) {
      dom.sourceSelect.appendChild(createEl("option", "", city));
      dom.destinationSelect.appendChild(createEl("option", "", city));
    });
  }

  function validateSearchForm() {
    const source = dom.sourceSelect.value.trim();
    const destination = dom.destinationSelect.value.trim();
    const journeyDate = dom.journeyDateInput.value.trim();
    const today = getTodayLocalString();
    dom.journeyDateInput.min = today;

    let firstInvalid = null;

    if (!source) {
      setFieldError(dom.sourceSelect, dom.sourceError, MESSAGES.MSG_01);
      firstInvalid = firstInvalid || dom.sourceSelect;
    } else {
      setFieldError(dom.sourceSelect, dom.sourceError, "");
    }

    if (!destination) {
      setFieldError(dom.destinationSelect, dom.destinationError, MESSAGES.MSG_01);
      firstInvalid = firstInvalid || dom.destinationSelect;
    } else if (source && source === destination) {
      setFieldError(dom.destinationSelect, dom.destinationError, MESSAGES.MSG_02);
      firstInvalid = firstInvalid || dom.destinationSelect;
    } else {
      setFieldError(dom.destinationSelect, dom.destinationError, "");
    }

    if (!journeyDate || !isValidDateString(journeyDate)) {
      setFieldError(dom.journeyDateInput, dom.dateError, MESSAGES.MSG_03);
      firstInvalid = firstInvalid || dom.journeyDateInput;
    } else if (journeyDate < today) {
      setFieldError(dom.journeyDateInput, dom.dateError, MESSAGES.MSG_04);
      firstInvalid = firstInvalid || dom.journeyDateInput;
    } else {
      setFieldError(dom.journeyDateInput, dom.dateError, "");
    }

    if (firstInvalid) {
      firstInvalid.focus();
      return null;
    }

    return { source: source, destination: destination, journeyDate: journeyDate };
  }

  function handleSearchSubmit(event) {
    event.preventDefault();
    const valid = validateSearchForm();
    if (!valid) {
      return;
    }

    state.search = valid;
    state.selectedBus = null;
    state.selectedSeats = [];
    state.passengerDraft = {};
    state.mobileDraft = "";
    showAlert(dom.resultsAlert, "");
    renderBusResults();
    showScreen("results");
  }

  /* ------------------------------------------------------------------------
     10. Screen 2: Bus Results (FR-05 to FR-08, UC-02)
     ------------------------------------------------------------------------ */
  function getMatchingBuses(source, destination, journeyDate) {
    const today = getTodayLocalString();
    return BUS_CATALOG
      .filter(function (bus) {
        if (bus.source !== source || bus.destination !== destination) {
          return false;
        }
        if (journeyDate === today && hasBusDeparted(journeyDate, bus.departureTime)) {
          return false;
        }
        return true;
      })
      .sort(function (a, b) {
        return a.departureTime.localeCompare(b.departureTime);
      });
  }

  function renderBusResults() {
    const { source, destination, journeyDate } = state.search;
    const buses = getMatchingBuses(source, destination, journeyDate);
    const bookings = loadBookings();

    clearChildren(dom.busList);

    const busWord = buses.length === 1 ? "bus" : "buses";
    dom.resultsSummary.textContent =
      source + " to " + destination + " \u00B7 " + formatDisplayDate(journeyDate) +
      " \u00B7 " + buses.length + " " + busWord + " available";

    if (buses.length === 0) {
      const empty = createEl("div", "empty-state");
      empty.appendChild(createEl("p", "empty-state-title", MESSAGES.MSG_05));
      empty.appendChild(createEl("p", "empty-state-desc", "Press Back to pick a different route or date."));
      dom.busList.appendChild(empty);
      return;
    }

    buses.forEach(function (bus) {
      const booked = getBookedSeatsForTrip(bookings, bus.busId, source, destination, journeyDate);
      const availableCount = TOTAL_SEATS - booked.size;

      const card = createEl("article", "card bus-card");

      const header = createEl("div", "bus-card-header");
      const titleWrap = createEl("div");
      titleWrap.appendChild(createEl("h2", "bus-name", bus.name));
      titleWrap.appendChild(createEl("p", "bus-number mono", bus.number));
      header.appendChild(titleWrap);
      header.appendChild(createEl("span", "bus-price mono", formatCurrency(bus.price)));

      const meta = createEl("div", "bus-card-meta");
      const timesEl = createEl("span", "bus-times mono", bus.departureTime + " \u2192 " + bus.arrivalTime);
      if (bus.isNextDay) {
        timesEl.appendChild(createEl("span", "next-day-note", " (next day)"));
      }
      meta.appendChild(timesEl);

      const seatWord = availableCount === 1 ? "seat" : "seats";
      const seatClass = availableCount === 0 ? "seat-count is-full" : availableCount <= 6 ? "seat-count is-low" : "seat-count";
      const seatText = availableCount === 0 ? "0 seats left" : availableCount + " " + seatWord + " left";
      meta.appendChild(createEl("span", seatClass, seatText));

      const selectBtn = createEl("button", "btn btn-primary btn-block", availableCount === 0 ? "Full" : "Select Seats");
      selectBtn.type = "button";
      selectBtn.disabled = availableCount === 0;
      selectBtn.addEventListener("click", function () {
        handleSelectBus(bus);
      });

      const bodyWrap = createEl("div");
      bodyWrap.appendChild(header);
      bodyWrap.appendChild(meta);

      card.appendChild(bodyWrap);
      card.appendChild(selectBtn);
      dom.busList.appendChild(card);
    });
  }

  function handleSelectBus(bus) {
    if (hasBusDeparted(state.search.journeyDate, bus.departureTime)) {
      showAlert(dom.resultsAlert, MESSAGES.MSG_13, "danger");
      renderBusResults();
      return;
    }

    state.selectedBus = bus;
    state.selectedSeats = [];
    state.passengerDraft = {};
    state.mobileDraft = "";
    showAlert(dom.resultsAlert, "");
    showAlert(dom.seatsAlert, "");
    renderSeatSelection();
    showScreen("seats");
  }

  /* ------------------------------------------------------------------------
     11. Screen 3: Seat Selection (FR-09 to FR-13, UC-03)
     ------------------------------------------------------------------------ */
  function updateSeatSummary() {
    const sorted = state.selectedSeats.slice().sort(function (a, b) {
      return a - b;
    });
    const price = state.selectedBus ? state.selectedBus.price : 0;
    dom.selectedSeatsText.textContent = sorted.length > 0 ? sorted.join(", ") : "None";
    dom.selectedTotalText.textContent = formatCurrency(sorted.length * price);
  }

  function renderSeatSelection() {
    const bus = state.selectedBus;
    const { source, destination, journeyDate } = state.search;
    if (!bus) {
      return;
    }

    const bookings = loadBookings();
    const bookedSeats = getBookedSeatsForTrip(bookings, bus.busId, source, destination, journeyDate);

    // Drop any selected seats that became booked in another tab
    state.selectedSeats = state.selectedSeats.filter(function (seat) {
      return !bookedSeats.has(seat);
    });

    dom.seatsTripSummary.textContent =
      bus.name + " (" + bus.number + ") \u00B7 " + source + " \u2192 " + destination +
      " \u00B7 " + formatDisplayDate(journeyDate) + ", " + bus.departureTime;

    clearChildren(dom.seatGrid);

    const rows = TOTAL_SEATS / 4;
    for (let row = 0; row < rows; row += 1) {
      const base = row * 4;
      const rowSeats = [base + 1, base + 2, null, base + 3, base + 4];

      rowSeats.forEach(function (seatNum) {
        if (seatNum === null) {
          const aisleLabel = row === 4 ? "aisle" : "";
          const aisle = createEl("span", "seat-aisle", aisleLabel);
          aisle.setAttribute("aria-hidden", "true");
          dom.seatGrid.appendChild(aisle);
          return;
        }

        const isBooked = bookedSeats.has(seatNum);
        const isSelected = state.selectedSeats.indexOf(seatNum) !== -1;

        const btn = createEl("button", "seat-btn", String(seatNum));
        btn.type = "button";
        btn.setAttribute("data-seat", String(seatNum));

        if (isBooked) {
          btn.classList.add("is-booked");
          btn.disabled = true;
          btn.setAttribute("aria-disabled", "true");
          btn.setAttribute("aria-label", "Seat " + seatNum + ", booked");
        } else if (isSelected) {
          btn.classList.add("is-selected");
          btn.setAttribute("aria-pressed", "true");
          btn.setAttribute("aria-label", "Seat " + seatNum + ", selected");
        } else {
          btn.classList.add("is-available");
          btn.setAttribute("aria-pressed", "false");
          btn.setAttribute("aria-label", "Seat " + seatNum + ", available");
        }

        btn.addEventListener("click", function () {
          handleSeatToggle(seatNum, btn, bookedSeats);
        });

        dom.seatGrid.appendChild(btn);
      });
    }

    updateSeatSummary();
  }

  function handleSeatToggle(seatNum, btn, bookedSeats) {
    if (bookedSeats.has(seatNum)) {
      return;
    }

    const existingIdx = state.selectedSeats.indexOf(seatNum);
    if (existingIdx !== -1) {
      state.selectedSeats.splice(existingIdx, 1);
      btn.classList.remove("is-selected");
      btn.classList.add("is-available");
      btn.setAttribute("aria-pressed", "false");
      btn.setAttribute("aria-label", "Seat " + seatNum + ", available");
      showAlert(dom.seatsAlert, "");
    } else {
      if (state.selectedSeats.length >= MAX_SEATS_PER_BOOKING) {
        showAlert(dom.seatsAlert, MESSAGES.MSG_06, "danger");
        return;
      }
      state.selectedSeats.push(seatNum);
      btn.classList.remove("is-available");
      btn.classList.add("is-selected");
      btn.setAttribute("aria-pressed", "true");
      btn.setAttribute("aria-label", "Seat " + seatNum + ", selected");
      showAlert(dom.seatsAlert, "");
    }

    updateSeatSummary();
  }

  function handleContinueToPassenger() {
    if (!state.selectedBus) {
      return;
    }
    if (hasBusDeparted(state.search.journeyDate, state.selectedBus.departureTime)) {
      showAlert(dom.seatsAlert, MESSAGES.MSG_13, "danger");
      return;
    }
    if (state.selectedSeats.length === 0) {
      showAlert(dom.seatsAlert, MESSAGES.MSG_07, "danger");
      const firstAvailable = dom.seatGrid.querySelector(".seat-btn:not(:disabled)");
      if (firstAvailable) {
        firstAvailable.focus();
      }
      return;
    }

    showAlert(dom.seatsAlert, "");
    showAlert(dom.passengerAlert, "");
    renderPassengerForm();
    showScreen("passenger");
  }

  /* ------------------------------------------------------------------------
     12. Screen 4: Passenger Details (FR-14 to FR-18, UC-04)
     ------------------------------------------------------------------------ */
  function savePassengerDraft() {
    state.selectedSeats.forEach(function (seatNum) {
      const nameInput = document.getElementById("passenger-name-" + seatNum);
      const ageInput = document.getElementById("passenger-age-" + seatNum);
      const genderSelect = document.getElementById("passenger-gender-" + seatNum);
      if (nameInput && ageInput && genderSelect) {
        state.passengerDraft[seatNum] = {
          name: nameInput.value,
          age: ageInput.value,
          gender: genderSelect.value
        };
      }
    });
    state.mobileDraft = dom.mobileInput.value;
  }

  function renderPassengerForm() {
    const bus = state.selectedBus;
    const sortedSeats = state.selectedSeats.slice().sort(function (a, b) {
      return a - b;
    });
    state.selectedSeats = sortedSeats;

    dom.passengerSummary.textContent =
      bus.name + " \u00B7 Seats " + sortedSeats.join(", ") +
      " \u00B7 Total " + formatCurrency(sortedSeats.length * bus.price);

    clearChildren(dom.passengerGroups);

    sortedSeats.forEach(function (seatNum) {
      const draft = state.passengerDraft[seatNum] || { name: "", age: "", gender: "" };

      const card = createEl("div", "card passenger-card");
      card.appendChild(createEl("h2", "passenger-card-title", "Seat " + seatNum));

      // Name field
      const nameGroup = createEl("div", "form-group");
      const nameId = "passenger-name-" + seatNum;
      const nameErrId = "passenger-name-error-" + seatNum;
      const nameLabel = createEl("label", "form-label", "Name");
      nameLabel.setAttribute("for", nameId);
      const nameInput = createEl("input", "form-control");
      nameInput.type = "text";
      nameInput.id = nameId;
      nameInput.name = "name_" + seatNum;
      nameInput.maxLength = MAX_NAME_LENGTH;
      nameInput.placeholder = "Enter passenger name";
      nameInput.value = draft.name;
      nameInput.setAttribute("aria-describedby", nameErrId);
      nameInput.required = true;
      const nameError = createEl("p", "field-error");
      nameError.id = nameErrId;
      nameError.setAttribute("role", "alert");
      nameError.hidden = true;
      nameGroup.appendChild(nameLabel);
      nameGroup.appendChild(nameInput);
      nameGroup.appendChild(nameError);

      // Age & Gender row
      const row = createEl("div", "passenger-row");

      // Age field
      const ageGroup = createEl("div", "form-group");
      const ageId = "passenger-age-" + seatNum;
      const ageErrId = "passenger-age-error-" + seatNum;
      const ageLabel = createEl("label", "form-label", "Age");
      ageLabel.setAttribute("for", ageId);
      const ageInput = createEl("input", "form-control");
      ageInput.type = "number";
      ageInput.id = ageId;
      ageInput.name = "age_" + seatNum;
      ageInput.inputMode = "numeric";
      ageInput.min = "1";
      ageInput.max = "120";
      ageInput.step = "1";
      ageInput.placeholder = "1-120";
      ageInput.value = draft.age;
      ageInput.setAttribute("aria-describedby", ageErrId);
      ageInput.required = true;
      const ageError = createEl("p", "field-error");
      ageError.id = ageErrId;
      ageError.setAttribute("role", "alert");
      ageError.hidden = true;
      ageGroup.appendChild(ageLabel);
      ageGroup.appendChild(ageInput);
      ageGroup.appendChild(ageError);

      // Gender field
      const genderGroup = createEl("div", "form-group");
      const genderId = "passenger-gender-" + seatNum;
      const genderErrId = "passenger-gender-error-" + seatNum;
      const genderLabel = createEl("label", "form-label", "Gender");
      genderLabel.setAttribute("for", genderId);
      const genderSelect = createEl("select", "form-control");
      genderSelect.id = genderId;
      genderSelect.name = "gender_" + seatNum;
      genderSelect.setAttribute("aria-describedby", genderErrId);
      genderSelect.required = true;
      const placeholderOpt = createEl("option", "", "Select gender");
      placeholderOpt.value = "";
      genderSelect.appendChild(placeholderOpt);
      GENDERS.forEach(function (g) {
        genderSelect.appendChild(createEl("option", "", g));
      });
      genderSelect.value = draft.gender;
      const genderError = createEl("p", "field-error");
      genderError.id = genderErrId;
      genderError.setAttribute("role", "alert");
      genderError.hidden = true;
      genderGroup.appendChild(genderLabel);
      genderGroup.appendChild(genderSelect);
      genderGroup.appendChild(genderError);

      row.appendChild(ageGroup);
      row.appendChild(genderGroup);

      card.appendChild(nameGroup);
      card.appendChild(row);
      dom.passengerGroups.appendChild(card);
    });

    dom.mobileInput.value = state.mobileDraft;
    setFieldError(dom.mobileInput, dom.mobileError, "");
  }

  function validatePassengerForm() {
    const passengers = [];
    let firstInvalid = null;

    state.selectedSeats.forEach(function (seatNum) {
      const nameInput = document.getElementById("passenger-name-" + seatNum);
      const nameError = document.getElementById("passenger-name-error-" + seatNum);
      const ageInput = document.getElementById("passenger-age-" + seatNum);
      const ageError = document.getElementById("passenger-age-error-" + seatNum);
      const genderSelect = document.getElementById("passenger-gender-" + seatNum);
      const genderError = document.getElementById("passenger-gender-error-" + seatNum);

      const trimmedName = nameInput.value.trim();
      const rawAge = ageInput.value.trim();
      const gender = genderSelect.value;

      if (!trimmedName || trimmedName.length > MAX_NAME_LENGTH) {
        setFieldError(nameInput, nameError, MESSAGES.MSG_08);
        firstInvalid = firstInvalid || nameInput;
      } else {
        setFieldError(nameInput, nameError, "");
      }

      const ageNum = Number(rawAge);
      const isValidAge =
        !ageInput.validity.badInput &&
        rawAge !== "" &&
        /^\d+$/.test(rawAge) &&
        Number.isInteger(ageNum) &&
        ageNum >= 1 &&
        ageNum <= 120;

      if (!isValidAge) {
        setFieldError(ageInput, ageError, MESSAGES.MSG_09);
        firstInvalid = firstInvalid || ageInput;
      } else {
        setFieldError(ageInput, ageError, "");
      }

      if (GENDERS.indexOf(gender) === -1) {
        setFieldError(genderSelect, genderError, MESSAGES.MSG_10);
        firstInvalid = firstInvalid || genderSelect;
      } else {
        setFieldError(genderSelect, genderError, "");
      }

      passengers.push({
        seat: seatNum,
        name: trimmedName,
        age: ageNum,
        gender: gender
      });
    });

    const mobile = dom.mobileInput.value.trim();
    if (!/^[6-9]\d{9}$/.test(mobile)) {
      setFieldError(dom.mobileInput, dom.mobileError, MESSAGES.MSG_11);
      firstInvalid = firstInvalid || dom.mobileInput;
    } else {
      setFieldError(dom.mobileInput, dom.mobileError, "");
    }

    if (firstInvalid) {
      firstInvalid.focus();
      return null;
    }

    return { passengers: passengers, mobile: mobile };
  }

  /* ------------------------------------------------------------------------
     13. Booking Confirmation Processing & Ticket Rendering (FR-19 to FR-22)
     ------------------------------------------------------------------------ */
  function handleConfirmBooking(event) {
    event.preventDefault();
    if (state.isProcessingStorage) {
      return;
    }
    showAlert(dom.passengerAlert, "");

    const validated = validatePassengerForm();
    if (!validated) {
      return;
    }

    const bus = state.selectedBus;
    const { source, destination, journeyDate } = state.search;
    if (!bus) {
      startNewSearch();
      return;
    }

    state.isProcessingStorage = true;
    const confirmBtn = document.getElementById("confirm-booking-btn");
    confirmBtn.disabled = true;

    withStorageLock(function () {
      // Re-check departure time right before saving
      if (hasBusDeparted(journeyDate, bus.departureTime)) {
        showAlert(dom.passengerAlert, MESSAGES.MSG_13, "danger");
        return;
      }

      // Re-read bookings from Local Storage to prevent double booking (FR-19, TC-32)
      const latestBookings = loadBookings();
      const bookedSeats = getBookedSeatsForTrip(latestBookings, bus.busId, source, destination, journeyDate);
      const hasConflict = state.selectedSeats.some(function (seat) {
        return bookedSeats.has(seat);
      });

      if (hasConflict) {
        savePassengerDraft();
        renderSeatSelection();
        showAlert(dom.seatsAlert, MESSAGES.MSG_12, "danger");
        showScreen("seats");
        return;
      }

      const seatsCopy = state.selectedSeats.slice().sort(function (a, b) {
        return a - b;
      });

      const booking = {
        bookingId: generateUniqueBookingId(latestBookings),
        busId: bus.busId,
        busName: bus.name,
        busNumber: bus.number,
        source: source,
        destination: destination,
        journeyDate: journeyDate,
        departureTime: bus.departureTime,
        arrivalTime: bus.arrivalTime,
        isNextDay: Boolean(bus.isNextDay),
        price: bus.price,
        seats: seatsCopy,
        passengers: validated.passengers,
        mobile: validated.mobile,
        totalPrice: bus.price * seatsCopy.length,
        status: "Confirmed",
        createdAt: getNowLocalIsoString()
      };

      latestBookings.push(booking);
      if (!saveBookings(latestBookings)) {
        showAlert(dom.passengerAlert, MESSAGES.MSG_14, "danger");
        return;
      }

      // Clear active draft so booking cannot be submitted twice
      state.lastConfirmedBooking = booking;
      state.selectedBus = null;
      state.selectedSeats = [];
      state.passengerDraft = {};
      state.mobileDraft = "";

      renderTicketCard(dom.confirmationTicket, booking, "Confirmed", true);
      showScreen("confirmation");
    }).finally(function () {
      state.isProcessingStorage = false;
      confirmBtn.disabled = false;
    });
  }

  function renderTicketCard(container, booking, displayStatus, isConfirmationView) {
    clearChildren(container);

    const banner = createEl("div", "ticket-banner");
    if (displayStatus === "Cancelled") {
      banner.classList.add("is-cancelled");
    } else if (displayStatus === "Completed") {
      banner.classList.add("is-completed");
    }

    if (displayStatus === "Confirmed") {
      banner.appendChild(createCheckSvg());
    }

    const bannerText = createEl("div");
    const bannerHeading = isConfirmationView
      ? "BOOKING CONFIRMED"
      : "Status: " + displayStatus;
    bannerText.appendChild(createEl("p", "ticket-banner-title", bannerHeading));
    bannerText.appendChild(createEl("p", "ticket-banner-id mono", "Booking ID: " + booking.bookingId));
    banner.appendChild(bannerText);

    const body = createEl("div", "ticket-body");

    // Bus & route summary
    const routeRow = createEl("div", "ticket-route-row");
    const busInfo = createEl("div");
    busInfo.appendChild(createEl("p", "ticket-bus-name", booking.busName || booking.busId));
    if (booking.busNumber) {
      busInfo.appendChild(createEl("p", "ticket-bus-num mono", booking.busNumber));
    }

    const routeRight = createEl("div", "ticket-route-right");
    routeRight.appendChild(createEl("p", "ticket-route-cities", booking.source + " \u2192 " + booking.destination));
    let timeText = formatDisplayDate(booking.journeyDate) + " \u00B7 " + booking.departureTime;
    if (booking.arrivalTime) {
      timeText += " \u2013 " + booking.arrivalTime + (booking.isNextDay ? " (next day)" : "");
    }
    routeRight.appendChild(createEl("p", "ticket-route-time mono", timeText));

    routeRow.appendChild(busInfo);
    routeRow.appendChild(routeRight);
    body.appendChild(routeRow);

    // Passengers list (strictly textContent so HTML like <b>Test</b> renders literally)
    const paxSection = createEl("div");
    paxSection.appendChild(createEl("p", "ticket-section-label", "Passengers"));
    const paxList = createEl("ul", "ticket-passengers");

    booking.passengers.forEach(function (pax) {
      const li = createEl("li", "ticket-passenger-row");
      li.appendChild(createEl("span", "ticket-seat-tag mono", "Seat " + pax.seat));
      li.appendChild(
        createEl("span", "ticket-passenger-info", pax.name + ", " + pax.age + ", " + pax.gender)
      );
      paxList.appendChild(li);
    });

    paxSection.appendChild(paxList);
    body.appendChild(paxSection);

    // Footer with mobile & total price
    const footer = createEl("div", "ticket-footer-row");
    const mobileWrap = createEl("span", "ticket-mobile", "Mobile: ");
    mobileWrap.appendChild(createEl("strong", "mono", booking.mobile));
    footer.appendChild(mobileWrap);
    footer.appendChild(createEl("span", "ticket-total mono", "Total: " + formatCurrency(booking.totalPrice)));
    body.appendChild(footer);

    container.appendChild(banner);
    container.appendChild(body);
  }

  /* ------------------------------------------------------------------------
     14. Screen 6: My Bookings, Details Modal & Cancellation (FR-23 to FR-27)
     ------------------------------------------------------------------------ */
  function setBookingsTab(tabName) {
    state.bookingsTab = tabName;
    const isUpcoming = tabName === "upcoming";

    dom.tabUpcoming.classList.toggle("is-active", isUpcoming);
    dom.tabUpcoming.setAttribute("aria-selected", String(isUpcoming));
    dom.panelUpcoming.hidden = !isUpcoming;

    dom.tabHistory.classList.toggle("is-active", !isUpcoming);
    dom.tabHistory.setAttribute("aria-selected", String(!isUpcoming));
    dom.panelHistory.hidden = isUpcoming;
  }

  function renderBookingCard(booking, displayStatus) {
    const card = createEl("article", "card booking-card");

    const top = createEl("div", "booking-card-top");
    top.appendChild(createEl("span", "booking-id mono", booking.bookingId));

    const pillClass =
      displayStatus === "Confirmed"
        ? "status-pill status-confirmed"
        : displayStatus === "Cancelled"
          ? "status-pill status-cancelled"
          : "status-pill status-completed";
    top.appendChild(createEl("span", pillClass, displayStatus));

    const details = createEl("div");
    details.appendChild(createEl("h2", "booking-route", booking.source + " \u2192 " + booking.destination));

    const busLabel = booking.busName ? " \u00B7 " + booking.busName : "";
    details.appendChild(
      createEl(
        "p",
        "booking-meta mono",
        formatDisplayDate(booking.journeyDate) + ", " + booking.departureTime + busLabel
      )
    );
    details.appendChild(
      createEl(
        "p",
        "booking-meta mono",
        "Seats " + booking.seats.join(", ") + " \u00B7 " + formatCurrency(booking.totalPrice)
      )
    );

    const actions = createEl("div", "booking-actions");
    const viewBtn = createEl("button", "btn btn-secondary", "View Details");
    viewBtn.type = "button";
    viewBtn.addEventListener("click", function () {
      openDetailsModal(booking, displayStatus);
    });
    actions.appendChild(viewBtn);

    if (displayStatus === "Confirmed") {
      const cancelBtn = createEl("button", "btn btn-danger", "Cancel Booking");
      cancelBtn.type = "button";
      cancelBtn.addEventListener("click", function () {
        openCancelModal(booking);
      });
      actions.appendChild(cancelBtn);
    }

    const upper = createEl("div");
    upper.appendChild(top);
    upper.appendChild(details);

    card.appendChild(upper);
    card.appendChild(actions);
    return card;
  }

  function renderMyBookings() {
    const bookings = loadBookings();
    const upcoming = [];
    const history = [];

    bookings.forEach(function (booking) {
      const displayStatus = getDisplayStatus(booking);
      if (displayStatus === "Confirmed") {
        upcoming.push({ booking: booking, displayStatus: displayStatus });
      } else {
        history.push({ booking: booking, displayStatus: displayStatus });
      }
    });

    upcoming.sort(function (a, b) {
      return (
        getDepartureDateTime(a.booking.journeyDate, a.booking.departureTime).getTime() -
        getDepartureDateTime(b.booking.journeyDate, b.booking.departureTime).getTime()
      );
    });

    history.sort(function (a, b) {
      const aKey = a.booking.createdAt || a.booking.journeyDate;
      const bKey = b.booking.createdAt || b.booking.journeyDate;
      return String(bKey).localeCompare(String(aKey));
    });

    clearChildren(dom.upcomingList);
    if (upcoming.length === 0) {
      const empty = createEl("div", "empty-state");
      empty.appendChild(createEl("p", "empty-state-title", MESSAGES.MSG_16));
      empty.appendChild(createEl("p", "empty-state-desc", "Your upcoming bus trips will appear here."));
      dom.upcomingList.appendChild(empty);
    } else {
      upcoming.forEach(function (item) {
        dom.upcomingList.appendChild(renderBookingCard(item.booking, item.displayStatus));
      });
    }

    clearChildren(dom.historyList);
    if (history.length === 0) {
      const empty = createEl("div", "empty-state");
      empty.appendChild(createEl("p", "empty-state-title", MESSAGES.MSG_16));
      empty.appendChild(createEl("p", "empty-state-desc", "Completed and cancelled bookings will appear here."));
      dom.historyList.appendChild(empty);
    } else {
      history.forEach(function (item) {
        dom.historyList.appendChild(renderBookingCard(item.booking, item.displayStatus));
      });
    }

    setBookingsTab(state.bookingsTab);
  }

  function openMyBookings(tabName) {
    showAlert(dom.bookingsAlert, "");
    state.bookingsTab = tabName || "upcoming";
    renderMyBookings();
    showScreen("bookings");
  }

  function openDetailsModal(booking, displayStatus) {
    state.lastFocusedElement = document.activeElement;
    clearChildren(dom.detailsModalBody);
    const ticketWrap = createEl("div", "card ticket-card");
    renderTicketCard(ticketWrap, booking, displayStatus, false);
    dom.detailsModalBody.appendChild(ticketWrap);
    dom.detailsModal.hidden = false;
    dom.detailsModalClose.focus();
  }

  function closeDetailsModal() {
    dom.detailsModal.hidden = true;
    if (state.lastFocusedElement && typeof state.lastFocusedElement.focus === "function") {
      state.lastFocusedElement.focus();
    }
  }

  function openCancelModal(booking) {
    state.lastFocusedElement = document.activeElement;
    state.pendingCancelId = booking.bookingId;
    clearChildren(dom.cancelModalSummary);
    dom.cancelModalSummary.appendChild(createEl("p", "mono", "Booking ID: " + booking.bookingId));
    dom.cancelModalSummary.appendChild(createEl("p", "", booking.source + " \u2192 " + booking.destination));
    dom.cancelModalSummary.appendChild(
      createEl(
        "p",
        "mono",
        formatDisplayDate(booking.journeyDate) + ", " + booking.departureTime +
        " \u00B7 Seats " + booking.seats.join(", ")
      )
    );
    dom.cancelModal.hidden = false;
    dom.cancelDismissBtn.focus();
  }

  function closeCancelModal() {
    dom.cancelModal.hidden = true;
    state.pendingCancelId = null;
    if (state.lastFocusedElement && typeof state.lastFocusedElement.focus === "function") {
      state.lastFocusedElement.focus();
    }
  }

  function handleConfirmCancellation() {
    const cancelId = state.pendingCancelId;
    closeCancelModal();

    if (!cancelId || state.isProcessingStorage) {
      return;
    }

    state.isProcessingStorage = true;
    withStorageLock(function () {
      const bookings = loadBookings();
      const index = bookings.findIndex(function (b) {
        return b.bookingId === cancelId;
      });

      if (index === -1) {
        renderMyBookings();
        return;
      }

      const target = bookings[index];
      if (target.status === "Cancelled") {
        renderMyBookings();
        return;
      }

      // UC-07 exception: refuse cancellation if bus departed while popup was open
      if (hasBusDeparted(target.journeyDate, target.departureTime)) {
        showAlert(dom.bookingsAlert, MESSAGES.MSG_13, "danger");
        renderMyBookings();
        return;
      }

      target.status = "Cancelled";
      if (!saveBookings(bookings)) {
        showAlert(dom.bookingsAlert, MESSAGES.MSG_14, "danger");
        return;
      }

      showAlert(
        dom.bookingsAlert,
        "Booking " + target.bookingId + " cancelled. Its seats are now available.",
        "success"
      );
      renderMyBookings();
    }).finally(function () {
      state.isProcessingStorage = false;
    });
  }

  function trapModalFocus(modalEl, event) {
    const focusable = Array.from(
      modalEl.querySelectorAll(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    ).filter(function (el) {
      return el.offsetParent !== null;
    });

    if (focusable.length === 0) {
      event.preventDefault();
      return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];

    if (event.shiftKey) {
      if (document.activeElement === first || !modalEl.contains(document.activeElement)) {
        event.preventDefault();
        last.focus();
      }
    } else if (document.activeElement === last || !modalEl.contains(document.activeElement)) {
      event.preventDefault();
      first.focus();
    }
  }

  /* ------------------------------------------------------------------------
     15. Event Wiring & Initialization
     ------------------------------------------------------------------------ */
  function handleStepClick(event) {
    const btn = event.currentTarget;
    if (btn.disabled) {
      return;
    }
    const target = btn.getAttribute("data-step-target");
    if (target === "home") {
      showAlert(dom.resultsAlert, "");
      showScreen("home");
    } else if (target === "results") {
      renderBusResults();
      showScreen("results");
    } else if (target === "seats") {
      if (state.currentScreen === "passenger") {
        savePassengerDraft();
      }
      renderSeatSelection();
      showScreen("seats");
    }
  }

  function bindEvents() {
    dom.brandLink.addEventListener("click", function (event) {
      event.preventDefault();
      startNewSearch();
    });

    dom.navHome.addEventListener("click", startNewSearch);
    dom.navBookings.addEventListener("click", function () {
      openMyBookings("upcoming");
    });

    dom.stepItems.forEach(function (item) {
      const btn = item.querySelector(".step-btn");
      btn.addEventListener("click", handleStepClick);
    });

    // Home search form
    dom.searchForm.addEventListener("submit", handleSearchSubmit);
    dom.sourceSelect.addEventListener("change", function () {
      setFieldError(dom.sourceSelect, dom.sourceError, "");
    });
    dom.destinationSelect.addEventListener("change", function () {
      setFieldError(dom.destinationSelect, dom.destinationError, "");
    });
    dom.journeyDateInput.addEventListener("change", function () {
      setFieldError(dom.journeyDateInput, dom.dateError, "");
    });

    // Back buttons
    dom.backToHome.addEventListener("click", function () {
      showAlert(dom.resultsAlert, "");
      showScreen("home");
    });

    dom.backToResults.addEventListener("click", function () {
      showAlert(dom.seatsAlert, "");
      renderBusResults();
      showScreen("results");
    });

    dom.backToSeats.addEventListener("click", function () {
      savePassengerDraft();
      showAlert(dom.passengerAlert, "");
      renderSeatSelection();
      showScreen("seats");
    });

    // Seat selection continue
    dom.continueToPassenger.addEventListener("click", handleContinueToPassenger);

    // Passenger form submit
    dom.passengerForm.addEventListener("submit", handleConfirmBooking);

    // Confirmation actions
    dom.viewMyBookingsBtn.addEventListener("click", function () {
      openMyBookings("upcoming");
    });
    dom.bookAnotherBtn.addEventListener("click", startNewSearch);

    // My Bookings tabs
    dom.tabUpcoming.addEventListener("click", function () {
      setBookingsTab("upcoming");
    });
    dom.tabHistory.addEventListener("click", function () {
      setBookingsTab("history");
    });

    // Details modal close
    dom.detailsModalClose.addEventListener("click", closeDetailsModal);
    dom.detailsModalOk.addEventListener("click", closeDetailsModal);
    dom.detailsModal.addEventListener("click", function (event) {
      if (event.target === dom.detailsModal) {
        closeDetailsModal();
      }
    });

    // Cancel modal controls
    dom.cancelModalClose.addEventListener("click", closeCancelModal);
    dom.cancelDismissBtn.addEventListener("click", closeCancelModal);
    dom.cancelConfirmBtn.addEventListener("click", handleConfirmCancellation);
    dom.cancelModal.addEventListener("click", function (event) {
      if (event.target === dom.cancelModal) {
        closeCancelModal();
      }
    });

    // Escape closes open modal; Tab is trapped inside active modal dialog
    document.addEventListener("keydown", function (event) {
      const activeModal = !dom.cancelModal.hidden
        ? dom.cancelModal
        : !dom.detailsModal.hidden
          ? dom.detailsModal
          : null;

      if (!activeModal) {
        return;
      }

      if (event.key === "Escape") {
        if (activeModal === dom.cancelModal) {
          closeCancelModal();
        } else {
          closeDetailsModal();
        }
      } else if (event.key === "Tab") {
        trapModalFocus(activeModal, event);
      }
    });

    // Sync results/seats/bookings when another browser tab updates Local Storage
    window.addEventListener("storage", function (event) {
      if (event.key !== STORAGE_KEY) {
        return;
      }
      if (state.currentScreen === "results") {
        renderBusResults();
      } else if (state.currentScreen === "seats") {
        renderSeatSelection();
      } else if (state.currentScreen === "bookings") {
        renderMyBookings();
      }
    });
  }

  function init() {
    populateCityDropdowns();
    dom.journeyDateInput.min = getTodayLocalString();
    bindEvents();
    showScreen("home");
  }

  init();
})();
