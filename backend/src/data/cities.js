/**
 * Curated Indian urban & campus pilot corridors for RouteSense AI.
 * Includes Bengaluru (Market Entry Case pilot city), Hyderabad, Chennai,
 * and Tadepalligudem / AP (home region of Sri Vasavi Engineering College).
 */

const CITIES = {
  bengaluru: {
    id: "bengaluru",
    name: "Bengaluru",
    state: "Karnataka",
    badge: "Pilot City",
    center: { lat: 12.9716, lng: 77.5946 },
    zoom: 12,
    congestionBase: 0.62,
    defaultSource: "indiranagar",
    defaultDestination: "electronic_city",
    landmarks: [
      { id: "majestic", name: "Majestic Bus Stand", category: "Transit", lat: 12.9776, lng: 77.5713 },
      { id: "indiranagar", name: "Indiranagar Metro", category: "Residential", lat: 12.9784, lng: 77.6408 },
      { id: "koramangala", name: "Koramangala Sony Signal", category: "Commercial", lat: 12.9352, lng: 77.6245 },
      { id: "silk_board", name: "Silk Board Junction", category: "Hotspot", lat: 12.9172, lng: 77.6228 },
      { id: "electronic_city", name: "Electronic City Phase 1", category: "IT Hub", lat: 12.8456, lng: 77.6603 },
      { id: "whitefield", name: "Whitefield ITPL", category: "IT Hub", lat: 12.9854, lng: 77.7361 },
      { id: "hebbal", name: "Hebbal Flyover", category: "Hotspot", lat: 13.0358, lng: 77.5970 },
      { id: "airport", name: "Kempegowda Intl Airport", category: "Airport", lat: 13.1986, lng: 77.7066 },
      { id: "pes_univ", name: "PES University (Ring Rd)", category: "Campus", lat: 12.9345, lng: 77.5345 },
      { id: "rv_college", name: "RV College of Engineering", category: "Campus", lat: 12.9237, lng: 77.4987 },
    ],
  },
  tadepalligudem: {
    id: "tadepalligudem",
    name: "Tadepalligudem",
    state: "Andhra Pradesh",
    badge: "Campus Pilot",
    center: { lat: 16.8147, lng: 81.5270 },
    zoom: 12,
    congestionBase: 0.38,
    defaultSource: "tpg_railway",
    defaultDestination: "svec",
    landmarks: [
      { id: "svec", name: "Sri Vasavi Engineering College", category: "Campus", lat: 16.8548, lng: 81.4946 },
      { id: "tpg_railway", name: "Tadepalligudem Railway Station", category: "Transit", lat: 16.8114, lng: 81.5269 },
      { id: "nit_ap", name: "NIT Andhra Pradesh", category: "Campus", lat: 16.8350, lng: 81.5419 },
      { id: "tpg_bus", name: "Tadepalligudem Bus Complex", category: "Transit", lat: 16.8135, lng: 81.5245 },
      { id: "pentapadu", name: "Pentapadu Junction", category: "Hotspot", lat: 16.7989, lng: 81.5396 },
      { id: "tanuku", name: "Tanuku Town Centre", category: "Town", lat: 16.7566, lng: 81.6816 },
      { id: "eluru", name: "Eluru Railway Station", category: "Transit", lat: 16.7107, lng: 81.0952 },
      { id: "bhimavaram", name: "Bhimavaram Bus Stand", category: "Town", lat: 16.5449, lng: 81.5212 },
    ],
  },
  hyderabad: {
    id: "hyderabad",
    name: "Hyderabad",
    state: "Telangana",
    badge: "Metro Corridor",
    center: { lat: 17.4200, lng: 78.4400 },
    zoom: 12,
    congestionBase: 0.56,
    defaultSource: "secunderabad",
    defaultDestination: "hitech_city",
    landmarks: [
      { id: "secunderabad", name: "Secunderabad Railway Station", category: "Transit", lat: 17.4344, lng: 78.5013 },
      { id: "hitech_city", name: "HITEC City Cyber Towers", category: "IT Hub", lat: 17.4504, lng: 78.3808 },
      { id: "gachibowli", name: "Gachibowli Financial District", category: "IT Hub", lat: 17.4193, lng: 78.3428 },
      { id: "banjara", name: "Banjara Hills Road No 12", category: "Commercial", lat: 17.4106, lng: 78.4366 },
      { id: "jntuh", name: "JNTU Hyderabad Campus", category: "Campus", lat: 17.4933, lng: 78.3914 },
      { id: "rgia", name: "RGIA Airport Shamshabad", category: "Airport", lat: 17.2403, lng: 78.4294 },
      { id: "charminar", name: "Charminar Old City", category: "Commercial", lat: 17.3616, lng: 78.4747 },
    ],
  },
  chennai: {
    id: "chennai",
    name: "Chennai",
    state: "Tamil Nadu",
    badge: "Coastal Metro",
    center: { lat: 13.0400, lng: 80.2400 },
    zoom: 12,
    congestionBase: 0.54,
    defaultSource: "guindy",
    defaultDestination: "omr_siruseri",
    landmarks: [
      { id: "central", name: "Chennai Central Station", category: "Transit", lat: 13.0827, lng: 80.2750 },
      { id: "guindy", name: "Guindy Kathipara Junction", category: "Hotspot", lat: 13.0067, lng: 80.2035 },
      { id: "anna_univ", name: "Anna University Campus", category: "Campus", lat: 13.0109, lng: 80.2354 },
      { id: "t_nagar", name: "T. Nagar Pondy Bazaar", category: "Commercial", lat: 13.0418, lng: 80.2341 },
      { id: "airport_maa", name: "Chennai Airport (MAA)", category: "Airport", lat: 12.9941, lng: 80.1709 },
      { id: "omr_siruseri", name: "OMR Sholinganallur IT Park", category: "IT Hub", lat: 12.9010, lng: 80.2279 },
    ],
  },
};

const PERSONAS = [
  {
    id: "student",
    label: "Student",
    subtitle: "Exams, labs & morning classes",
    targetReliability: 92,
    bufferPriority: "strict",
  },
  {
    id: "employee",
    label: "Employee",
    subtitle: "Office meetings & daily commute",
    targetReliability: 85,
    bufferPriority: "balanced",
  },
  {
    id: "traveller",
    label: "Traveller",
    subtitle: "Flights, trains & intercity transit",
    targetReliability: 95,
    bufferPriority: "ultra_safe",
  },
  {
    id: "delivery",
    label: "Delivery",
    subtitle: "SLA windows & last-mile deadlines",
    targetReliability: 90,
    bufferPriority: "sla",
  },
  {
    id: "commuter",
    label: "Daily Commuter",
    subtitle: "Balanced time vs delay risk",
    targetReliability: 80,
    bufferPriority: "balanced",
  },
  {
    id: "others",
    label: "Others",
    subtitle: "Custom trip or general travel",
    targetReliability: 85,
    bufferPriority: "balanced",
  },
];

function getCityList() {
  return Object.values(CITIES);
}

function getCity(cityId) {
  return CITIES[cityId] || CITIES.bengaluru;
}

module.exports = { CITIES, PERSONAS, getCityList, getCity };
