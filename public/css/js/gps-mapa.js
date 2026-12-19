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
  coordenadasTrilha = [];
  if (linhaTrilha) linhaTrilha.setLatLngs([]);
}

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
  })
  .bindTooltip(`Posição exata: ${nomeOperador}`, { permanent: false })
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
}

export function atualizarPinosNoMapa(ocorrencias) {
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

// --- RADAR DE PROXIMIDADE (10 KM) E ALERTA SONORO (20M) ---

export function ativarSomRadar() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (audioCtx.state === "suspended") audioCtx.resume();
  somAtivado = true;
  document.getElementById("btnAtivarSom").innerText = "Bipe Ativo (20m)";
  document.getElementById("btnAtivarSom").style.background = "#198754";
  tocarBipe("CORRIGIDO");
}

function tocarBipe(status) {
  if (!somAtivado || !audioCtx) return;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.type = "sine";
  osc.frequency.value = status === "CORRIGIDO" ? 880 : 440;
  gain.gain.setValueAtTime(0.3, audioCtx.currentTime);
  osc.start();
  osc.stop(audioCtx.currentTime + (status === "CORRIGIDO" ? 0.25 : 0.6));
}

export function fecharAlertaRadar() {
  document.getElementById("alertaProximidade").style.display = "none";
}

export function verificarProximidadePontos(posAtual, ocorrencias, forcarAtualizacaoLista = false) {
  const resumoBox = document.getElementById("resumoRadar");
  const listaBox = document.getElementById("listaRadarProximidade");

  if (!ocorrencias || ocorrencias.length === 0) {
    resumoBox.innerText = "Nenhuma ocorrência cadastrada no banco.";
    listaBox.innerHTML = "";
    return;
  }

  const raioMaximo = Number(document.getElementById("alcanceRadar").value) || 10000;

  const pontosNoRaio = ocorrencias
    .map(item => ({
      ...item,
      distanciaAtual: calcularDistancia(posAtual.lat, posAtual.lon, item.lat, item.lon)
    }))
    .filter(item => item.distanciaAtual <= raioMaximo)
    .sort((a, b) => a.distanciaAtual - b.distanciaAtual);

  for (const item of pontosNoRaio) {
    if (item.distanciaAtual <= RAIO_BIPE_IMEDIATO) {
      if (!pontosJaAlertados.has(item.id)) {
        pontosJaAlertados.add(item.id);
        exibirAlertaProximidade(item, Math.round(item.distanciaAtual));
      }
    } else if (item.distanciaAtual > RAIO_BIPE_IMEDIATO + 15) {
      pontosJaAlertados.delete(item.id);
    }
  }

  const agora = Date.now();
  if (!forcarAtualizacaoLista && (agora - ultimaAtualizacaoVisualRadar < INTERVALO_REDESENHO_RADAR_MS)) {
    return;
  }
  ultimaAtualizacaoVisualRadar = agora;

  const corrigidos = pontosNoRaio.filter(p => p.status === "CORRIGIDO").length;
  const pendentes = pontosNoRaio.length - corrigidos;

  resumoBox.innerHTML = `No raio de ${formatarDistancia(raioMaximo)}: <strong>${pontosNoRaio.length}</strong> pontos (${corrigidos} corrigidos, ${pendentes} pendentes)`;

  const top15Proximos = pontosNoRaio.slice(0, 15);
  listaBox.innerHTML = top15Proximos.map(item => {
    const isCorrigido = item.status === "CORRIGIDO";
    return `
      <div class="radar-linha ${isCorrigido ? 'corrigido' : ''}">
        <div>
          <strong>${item.codigo}</strong> - ${item.status}
          <div class="radar-desc">${item.descricaoAcao}</div>
        </div>
        <div class="radar-dist">a ${formatarDistancia(item.distanciaAtual)}</div>
      </div>
    `;
  }).join("");
}

function exibirAlertaProximidade(item, distanciaMetros) {
  const box = document.getElementById("alertaProximidade");
  const titulo = document.getElementById("alertaTitulo");
  const msg = document.getElementById("alertaMensagem");
  const isCorrigido = item.status === "CORRIGIDO";

  box.className = `alerta-radar ${isCorrigido ? "corrigido" : "pendente"}`;
  titulo.innerText = isCorrigido
    ? `✅ CORRIGIDO (${item.codigo}) - a ${distanciaMetros}m`
    : `⚠️ PENDENTE (${item.codigo}) - a ${distanciaMetros}m`;

  msg.innerHTML = isCorrigido
    ? `<strong>Manutenção concluída</strong> por ${item.corrigidoPor || "Equipe"} em ${item.corrigidoEm || "data registrada"}.<br>Serviço: ${item.descricaoAcao}`
    : `<strong>Ainda aguardando manutenção!</strong><br>Ação: ${item.descricaoAcao}`;

  box.style.display = "block";

  if ("vibrate" in navigator) {
    navigator.vibrate(isCorrigido ? [150, 100, 150] : [500]);
  }
  tocarBipe(item.status);
}
