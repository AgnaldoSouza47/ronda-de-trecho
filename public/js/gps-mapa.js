const RAIO_BIPE = 20, INTERVALO_RADAR = 4000;
const $ = (id) => document.getElementById(id);

let mapa = null, linhaTrilha = null, marcadorAtual = null, camadaPinos = null;
let coordsTrilha = [], ultimaAttRadar = 0, audioCtx = null, somAtivo = false;
const alertados = new Set();

export const calcularDistancia = (lat1, lon1, lat2, lon2) => {
  const rad = Math.PI / 180, dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 6371e3 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

export const formatarDistancia = (m) => m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${Math.round(m)} m`;
export const formatarTempo = (s) => [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map(v => String(v).padStart(2, "0")).join(":");
export const limparTrilhaMapa = () => { coordsTrilha = []; linhaTrilha?.setLatLngs([]); };
export const fecharAlertaRadar = () => { $("alertaProximidade").style.display = "none"; };

function initMapa(lat, lon, nome, ocorrencias) {
  if (mapa) return;
  mapa = L.map("mapaTrilha").setView([lat, lon], 16);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "© OpenStreetMap" }).addTo(mapa);
  linhaTrilha = L.polyline([], { color: "#007bff", weight: 5 }).addTo(mapa);
  camadaPinos = L.layerGroup().addTo(mapa);
  marcadorAtual = L.circleMarker([lat, lon], { radius: 8, fillColor: "#007bff", color: "#fff", weight: 2, fillOpacity: 1 })
    .bindTooltip(`Posição exata: ${nome}`).addTo(mapa);
  atualizarPinosNoMapa(ocorrencias);
}

export function atualizarTrilhaNoMapa(lat, lon, addLinha, nome, ocorrencias) {
  initMapa(lat, lon, nome, ocorrencias);
  marcadorAtual.setLatLng([lat, lon]).setTooltipContent(`Posição exata: ${nome}`);
  mapa.panTo([lat, lon]);
  if (addLinha) {
    coordsTrilha.push([lat, lon]);
    linhaTrilha.setLatLngs(coordsTrilha);
  }
}

export function atualizarPinosNoMapa(ocorrencias) {
  if (!camadaPinos || !ocorrencias) return;
  camadaPinos.clearLayers();
  ocorrencias.forEach(i => L.circleMarker([i.lat, i.lon], {
    radius: 7, fillColor: i.status === "CORRIGIDO" ? "#198754" : "#dc3545", color: "#fff", weight: 2, fillOpacity: 0.9
  }).bindPopup(`<strong>${i.codigo}</strong> (${i.status})<br>${i.descricaoAcao}`).addTo(camadaPinos));
}

export function ativarSomRadar() {
  audioCtx ||= new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === "suspended") audioCtx.resume();
  somAtivo = true;
  Object.assign($("btnAtivarSom"), { innerText: "Bipe Ativo (20m)", style: "background:#198754" });
  tocarBipe(true);
}

function tocarBipe(ok) {
  if (!somAtivo || !audioCtx) return;
  const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
  osc.connect(gain); gain.connect(audioCtx.destination);
  osc.frequency.value = ok ? 880 : 440;
  gain.gain.setValueAtTime(0.3, audioCtx.currentTime);
  osc.start();
  osc.stop(audioCtx.currentTime + (ok ? 0.25 : 0.6));
}

export function verificarProximidadePontos(pos, ocorrencias, forcar = false) {
  const resumo = $("resumoRadar"), lista = $("listaRadarProximidade");
  if (!ocorrencias?.length) return (resumo.innerText = "Nenhuma ocorrência cadastrada no banco.", lista.innerHTML = "");

  const raio = Number($("alcanceRadar").value) || 10000;
  const noRaio = ocorrencias
    .map(i => ({ ...i, dist: calcularDistancia(pos.lat, pos.lon, i.lat, i.lon) }))
    .filter(i => i.dist <= raio)
    .sort((a, b) => a.dist - b.dist);

  for (const i of noRaio) {
    if (i.dist <= RAIO_BIPE && !alertados.has(i.id)) {
      alertados.add(i.id);
      exibirAlerta(i, Math.round(i.dist));
    } else if (i.dist > RAIO_BIPE + 15) {
      alertados.delete(i.id);
    }
  }

  const agora = Date.now();
  if (!forcar && agora - ultimaAttRadar < INTERVALO_RADAR) return;
  ultimaAttRadar = agora;

  const okTotal = noRaio.filter(p => p.status === "CORRIGIDO").length;
  resumo.innerHTML = `No raio de ${formatarDistancia(raio)}: <strong>${noRaio.length}</strong> pontos (${okTotal} corrigidos, ${noRaio.length - okTotal} pendentes)`;

  lista.innerHTML = noRaio.slice(0, 15).map(i => `
    <div class="radar-linha ${i.status === "CORRIGIDO" ? "corrigido" : ""}">
      <div><strong>${i.codigo}</strong> - ${i.status}<div class="radar-desc">${i.descricaoAcao}</div></div>
      <div class="radar-dist">a ${formatarDistancia(i.dist)}</div>
    </div>`).join("");
}

function exibirAlerta(item, dist) {
  const ok = item.status === "CORRIGIDO", box = $("alertaProximidade");
  box.className = `alerta-radar ${ok ? "corrigido" : "pendente"}`;
  $("alertaTitulo").innerText = `${ok ? "✅ CORRIGIDO" : "⚠️ PENDENTE"} (${item.codigo}) - a ${dist}m`;
  $("alertaMensagem").innerHTML = ok
    ? `<strong>Manutenção concluída</strong> por ${item.corrigidoPor || "Equipe"} em ${item.corrigidoEm || "data registrada"}.<br>Serviço: ${item.descricaoAcao}`
    : `<strong>Ainda aguardando manutenção!</strong><br>Ação: ${item.descricaoAcao}`;
  box.style.display = "block";
  navigator.vibrate?.(ok ? [150, 100, 150] : [500]);
  tocarBipe(ok);
}