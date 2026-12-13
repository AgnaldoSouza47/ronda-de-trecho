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
