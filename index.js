const fs = require("fs");
const express = require("express");
const cors = require("cors");

const app = express();
const PORT = 3000;

// -------------------- Configurações básicas --------------------
app.use(cors()); // Permite requisições de outros domínios (necessário para frontend)
app.use(express.json()); // Permite receber dados em formato JSON
app.use(express.urlencoded({ extended: true })); // Permite receber dados codificados em URL

// -------------------- Constantes globais --------------------
const SAVE_FILE = "melhorRota.json"; // Nome do arquivo usado para salvar a melhor rota
const Raio_Terra = 6371.0; // Raio da Terra em km (usado na fórmula de Haversine)


// -------------------- Funções auxiliares --------------------

// Converte graus para radianos
function rad(x) {
  return x * Math.PI / 180.0;
}

// Calcula a distância geográfica entre dois pontos usando a fórmula de Haversine
function distanciaGeo(lat1, lon1, lat2, lon2) {
  let dlat = rad(lat2 - lat1); // Diferença de latitude em radianos
  let dlon = rad(lon2 - lon1); // Diferença de longitude em radianos

  // Fórmula de Haversine
  let a = Math.sin(dlat / 2) ** 2 +
          Math.cos(rad(lat1)) * Math.cos(rad(lat2)) *
          Math.sin(dlon / 2) ** 2;
  let c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return Raio_Terra * c; // Retorna a distância em km
}

// Gera uma chave única baseada nos nomes das cidades
function gerarCodigos(cidades) {
  const primeiraCidade = cidades[0].Nome.toUpperCase();
  const outras = cidades.slice(1)
    .map(c => c.Nome.toUpperCase())
    .sort()
    .join("-");
  return `${primeiraCidade}-${outras}`;
}

// Salva a melhor rota no arquivo JSON, se for melhor que a anterior
function salvarMelhor(rota, distancia, cidades) {
  const codigos = gerarCodigos(cidades);
  let data = {};

  if (fs.existsSync(SAVE_FILE)) {
    data = JSON.parse(fs.readFileSync(SAVE_FILE, "utf-8"));
  }

  if (!data[codigos] || distancia < data[codigos].distancia) {
    data[codigos] = { cidades, rota, distancia };
    fs.writeFileSync(SAVE_FILE, JSON.stringify(data, null, 2));
    console.log(`Melhor rota salva (${distancia.toFixed(2)} km)`);
  }
}

// Carrega uma rota previamente salva, se existir
function carregarMelhor(cidades) {
  console.log('melhor rota carregada')
  if (!fs.existsSync(SAVE_FILE)) return null;
  const codigos = gerarCodigos(cidades);
  const data = JSON.parse(fs.readFileSync(SAVE_FILE, "utf-8"));
  return data[codigos] || null;
}


// -------------------- Funções do algoritmo genético --------------------

// Cria a matriz de distâncias entre as cidades
function preCalcDist(cidades, Num_Cidades) {
  const dist = Array.from({ length: Num_Cidades }, () => Array(Num_Cidades).fill(0));
  for (let i = 0; i < Num_Cidades; i++) {
    for (let j = 0; j < Num_Cidades; j++) {
      if (i !== j) {
        dist[i][j] = distanciaGeo(
          cidades[i].Lat, cidades[i].Long,
          cidades[j].Lat, cidades[j].Long
        );
      }
    }
  }
  return dist;
}

// Calcula a aptidão (distância total) de uma rota
function fitness(rota, distancias) {
  let total = 0;
  for (let i = 0; i < rota.length - 1; i++) {
    total += distancias[rota[i]][rota[i + 1]]; // Soma a distância entre cidades consecutivas
  }
  total += distancias[rota[rota.length - 1]][rota[0]]; // Retorna à cidade inicial
  return total;
}

// Gera uma rota inicial aleatória mantendo a primeira cidade fixa
function gerarRotaAleatoria(Num_Cidades) {
  let rota = [...Array(Num_Cidades).keys()]; // [0, 1, 2, 3...]
  for (let i = 1; i < Num_Cidades; i++) {
    let j = 1 + Math.floor(Math.random() * (Num_Cidades - 1));
    [rota[i], rota[j]] = [rota[j], rota[i]];
  }
  return rota;
}

// Gera uma rota inicial Heuristica mantendo a primeira cidade fixa
function gerarRotaHeuristica(cidades, distancias){
  const Num_Cidades = cidades.length;
  let visitado = Array(Num_Cidades).fill(false)
  let rota=[0];
  visitado[0] = true
 for (let passo = 1; passo < Num_Cidades; passo++) {
    const ultima = rota[rota.length - 1];
    let prox = -1;
    let menorDist = Infinity;

    for (let j = 1; j < Num_Cidades; j++) {
      if (!visitado[j] && distancias[ultima][j] < menorDist) {
        menorDist = distancias[ultima][j];
        prox = j;
      }
    }

    rota.push(prox);
    visitado[prox] = true;
  }

  return rota;
}

// Cria a população inicial com 50% aleatória e 50% heurística
function gerarPopulacaoInicial(cidades, distancias, tamanhoPop) {
  const Num_Cidades = cidades.length;
  const metade = Math.floor(tamanhoPop / 2);
  let populacao = [];

  // Metade aleatória
  for (let i = 0; i < metade; i++) {
    populacao.push(gerarRotaAleatoria(Num_Cidades));
  }

  // Metade heurística — pequenas variações da rota heurística base
  const baseHeuristica = gerarRotaHeuristica(cidades, distancias);
  for (let i = 0; i < tamanhoPop - metade; i++) {
    let rota = [...baseHeuristica];
    // Pequena mutação para diversidade inicial
    if (Num_Cidades > 3) {
      let a = 1 + Math.floor(Math.random() * (Num_Cidades - 1));
      let b = 1 + Math.floor(Math.random() * (Num_Cidades - 1));
      [rota[a], rota[b]] = [rota[b], rota[a]];
    }
    populacao.push(rota);
  }

  return populacao;
}



// Seleção por torneio — escolhe o mais apto entre dois candidatos aleatórios
function torneio(populacao, aptidao) {
  let a = Math.floor(Math.random() * populacao.length);
  let b = Math.floor(Math.random() * populacao.length);
  return aptidao[a] < aptidao[b] ? populacao[a] : populacao[b];
}

// Realiza o crossover (recombinação) entre dois pais
function crossover(pai1, pai2, Num_Cidades) {
  let filho = new Array(Num_Cidades).fill(-1); // Inicia com -1 (posição vazia)
  filho[0] = 0; // Mantém a primeira cidade fixa

  // Define os pontos de corte aleatórios (sem incluir a cidade inicial)
  let inicio = 1 + Math.floor(Math.random() * (Num_Cidades - 1));
  let fim = 1 + Math.floor(Math.random() * (Num_Cidades - 1));
  if (inicio > fim) [inicio, fim] = [fim, inicio];

  // Copia o trecho entre os pontos do pai1
  for (let i = inicio; i <= fim; i++) filho[i] = pai1[i];

  // Preenche as lacunas com as cidades do pai2 (sem repetições)
  let pos = 1;
  for (let i = 1; i < Num_Cidades; i++) {
    let cidade = pai2[i];
    if (!filho.includes(cidade)) {
      while (filho[pos] !== -1) pos++;
      filho[pos] = cidade;
    }
  }
  return filho;
}

// Aplica mutação (troca duas cidades de posição com certa probabilidade)
function mutacao(rota, Taxa_Mutacao, Num_Cidades) {
  if (Math.random() < Taxa_Mutacao) {
    let a = 1 + Math.floor(Math.random() * (Num_Cidades - 1));
    let b = 1 + Math.floor(Math.random() * (Num_Cidades - 1));
    [rota[a], rota[b]] = [rota[b], rota[a]];
  }
}


// -------------------- Função principal --------------------
// Executa o algoritmo genético para o conjunto de cidades enviado
function executarAG(cidades, Populacao = 1000, Geracoes = 4000, Taxa_Mutacao = 0.1) {
  const Num_Cidades = cidades.length;
  const distancias = preCalcDist(cidades, Num_Cidades); // Pré-calcula todas as distâncias

  let melhorSalvo = carregarMelhor(cidades); // Tenta carregar rota salva
  let melhor = melhorSalvo ? melhorSalvo.rota : null;
  let melhorDist = melhorSalvo ? melhorSalvo.distancia : Infinity;

  // Cria a população inicial
let populacao = gerarPopulacaoInicial(cidades, distancias, Populacao);
  if (melhor) populacao[0] = melhor; // Usa a melhor rota salva (elitismo)

  let aptidao = new Array(Populacao); // Vetor para armazenar aptidão de cada indivíduo

  // Loop principal do algoritmo (evolução)
  for (let g = 0; g < Geracoes; g++) {
    for (let i = 0; i < Populacao; i++) {
      aptidao[i] = fitness(populacao[i], distancias); // Calcula a aptidão de cada indivíduo
      if (aptidao[i] < melhorDist) { // Se encontrou uma rota melhor
        melhorDist = aptidao[i];
        melhor = [...populacao[i]];
        salvarMelhor(melhor, melhorDist, cidades); // Atualiza o registro
      }
    }

    // Cria nova população com elitismo
    let novaPop = [melhor];
    while (novaPop.length < Populacao) {
      let pai1 = torneio(populacao, aptidao);
      let pai2 = torneio(populacao, aptidao);
      let filho = crossover(pai1, pai2, Num_Cidades);
      mutacao(filho, Taxa_Mutacao, Num_Cidades);
      novaPop.push(filho);
    }

    populacao = novaPop; // Atualiza a geração
  }

  // Retorna a melhor rota completa (incluindo volta à origem)
  console.log(`Melhor distância encontrada: ${melhorDist.toFixed(2)} km`);
  let rotaCompleta = [...melhor, melhor[0]];
  console.log("Melhor rota encontrada:", rotaCompleta.map(i => cidades[i].Nome));
  return { 
      melhorRota: rotaCompleta.map(i => cidades[i].Nome),
     distancia: melhorDist 
    };
}


// -------------------- Rotas do servidor Express --------------------

// Rota principal — mensagem simples
app.get("/", (req, res) => {
  res.send("Servidor do Algoritmo Genético rodando");
});

// Retorna as cidades do arquivo JSON
app.get("/cidades", (req, res) => {
  const cidades = JSON.parse(fs.readFileSync("Coordenadas.json", "utf-8")).cidades;
  res.json(cidades);
});

// Recebe as cidades via POST e executa o algoritmo genético
app.post("/encontrar-rota", (req, res) => {
  const cidades = req.body;
  
  // const cidades = [
  //     {
  //       "GEOCODIGO_MUNICIPIO": "4318705",
  //       "Nome": "SÃO LEOPOLDO",
  //       "Long": -51.14623456157218,
  //       "Lat": -29.765866542385105
  //     },
  //     {
  //       "GEOCODIGO_MUNICIPIO": "2103000",
  //       "Nome": "CAXIAS",
  //       "Long": -43.35853942851917,
  //       "Lat": -4.861674990159571
  //     },
  //     {
  //       "GEOCODIGO_MUNICIPIO": "4313409",
  //       "Nome": "NOVO HAMBURGO",
  //       "Long": -51.12860527763186,
  //       "Lat": -29.686326025177205
  //     },
  //     {
  //       "GEOCODIGO_MUNICIPIO": "4307609",
  //       "Nome": "ESTÂNCIA VELHA",
  //       "Long": -51.17429392498607,
  //       "Lat": -29.650147967601306
  //     },
  //     {
  //       "GEOCODIGO_MUNICIPIO": "4304606",
  //       "Nome": "CANOAS",
  //       "Long": -51.181029780687645,
  //       "Lat": -29.918696706490604
  //     },
  //     {
  //       "GEOCODIGO_MUNICIPIO": "1700707",
  //       "Nome": "ALVORADA",
  //       "Long": -49.12681140672999,
  //       "Lat": -12.478815320822651
  //     },
  //      {
  //       "GEOCODIGO_MUNICIPIO": "4307708",
  //       "Nome": "ESTEIO",
  //       "Long": -51.143837339432,
  //       "Lat": -29.85218629545805
  //     }
  //   ]

  
  if (!cidades || cidades.length < 2) {
    return res.status(400).json({ erro: "Envie um array de cidades válido" });
  }

  console.log("Iniciando cálculo da melhor rota...");
  console.time("Algoritmo Genético");
  const resultado = executarAG(cidades);
  console.timeEnd("Algoritmo Genético");

  res.json(resultado);
});


// -------------------- Inicializa o servidor --------------------
app.listen(PORT, () => {
  console.log(`Servidor rodando em http://localhost:${PORT}`);
});
