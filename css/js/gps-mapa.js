const RAIO_BIPE_IMEDIATO = 20;
const INTERVALO_REDESENHO_RADAR_MS = 4000;

let mapa = null;
let linhaTrilha = null;
let marcadorAtual = null;
let coordenadasTrilha = [];
let camadaPinosOcorrencias = null;

let ultimaAtualizacaoVisualRadar = 0;
let audioCtx = null;
let somAtivado = false;
let pontosJaAlertados = new Set();
export function calcularDistancia(lat1, lon1, lat2, lon2) {
  const R = 6371e3;
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatarDistancia(m) {
  return m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${Math.round(m)} m`;
}

export function formatarTempo(seg) {
  const h = Math.floor(seg / 3600);
  const m = Math.floor((seg % 3600) / 60);
  const s = seg % 60;
  return [h, m, s].map(v => v < 10 ? "0" + v : v).join(":");
}
// --- MAPA DA TRILHA (LEAFLET) ---
export function limparTrilhaMapa() {
  coordenadasTrilha = [];.bindTooltip(`Posição exata: ${nomeOperador}`, { permanent: false })
  .addTo(mapa);

  atualizarPinosNoMapa(ocorrencias);
}

  if (linhaTrilha) linhaTrilha.setLatLngs([]);


function inicializarMapaTrilha(lat, lon, nomeOperador, ocorrencias) {
  if (mapa) return;
  mapa = L.map("mapaTrilha").setView([lat, lon], 16);

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "© OpenStreetMap"
  }).addTo(mapa);

  linhaTrilha = L.polyline([], { color: "#007bff", weight: 5 }).addTo(mapa);
  camadaPinosOcorrencias = L.layerGroup().addTo(mapa);

  marcadorAtual = L.circleMarker([lat, lon], {
    radius: 8,
    fillColor: "#007bff",
    color: "#ffffff",
    weight: 2,
    fillOpacity: 1
  })  .bindTooltip(`Posição exata: ${nomeOperador}`, { permanent: false })
  .addTo(mapa);

  atualizarPinosNoMapa(ocorrencias);
}
export function atualizarTrilhaNoMapa(lat, lon, adicionarNaLinha, nomeOperador, ocorrencias) {
  inicializarMapaTrilha(lat, lon, nomeOperador, ocorrencias);
  marcadorAtual.setLatLng([lat, lon]);
  marcadorAtual.setTooltipContent(`Posição exata: ${nomeOperador}`);
  mapa.panTo([lat, lon]);

  if (adicionarNaLinha) {
    coordenadasTrilha.push([lat, lon]);
    linhaTrilha.setLatLngs(coordenadasTrilha);
  }
}export function atualizarPinosNoMapa(ocorrencias) {
  if (!camadaPinosOcorrencias || !ocorrencias) return;
  camadaPinosOcorrencias.clearLayers();

  ocorrencias.forEach(item => {
    const cor = item.status === "CORRIGIDO" ? "#198754" : "#dc3545";
    L.circleMarker([item.lat, item.lon], {
      radius: 7,
      fillColor: cor,
      color: "#fff",
      weight: 2,
      fillOpacity: 0.9
    })
    .bindPopup(`<strong>${item.codigo}</strong> (${item.status})<br>${item.descricaoAcao}`)
    .addTo(camadaPinosOcorrencias);
  });
}




