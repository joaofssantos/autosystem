/**
 * Mock de Ficha Técnica — Ford Focus Sedan Ghia 2.0 AT 2011
 * Dados precisos extraídos de https://www.fichacompleta.com.br/carros/ford/focus-sedan-ghia-2-0-at-2011
 */

export const mockFichaTecnicaFordFocus2011 = {
  // ========== Identificação ==========
  chassi: "9BWFE21J455123456",
  motor: "Duratec 2.0 16V Flex",
  cilindradas: 1999,
  potencia: "148 cv (gasolina) / 143 cv (álcool)",
  torqueMotor: "19,5 kgfm (gasolina) / 18,9 kgfm (álcool)",
  combustivel: "Gasolina / Álcool",
  cambio: "Automático 4 velocidades",
  velocidadeMaxima: "194 km/h",
  aceleracao0_100: "11,3 s",

  // ========== Dimensões e Peso ==========
  comprimento: 4481, // mm
  largura: 1840, // mm
  altura: 1497, // mm
  entreEixos: 2640, // mm
  pesoKg: 1365, // kg
  portaMalas: 526, // litros
  tanque: 55, // litros
  alturaMinSolo: 149, // mm
  bitolaDianteira: 1540, // mm
  bitolaTranseira: 1536, // mm
  cargaUtil: 400, // kg

  // ========== Pneus ==========
  pneus: {
    tamanho: "205/55 R16",
    dianteiros: "205/55 R16",
    traseiros: "205/55 R16",
    alturaFlanco: 113, // mm
  },

  // ========== Fluidos Recomendados ==========
  oleoMotor: "5W-30 Ford WSS-M2C913-B",
  capacidadeOleoL: 4.3,
  oleoGasolina: "Gasolina Comum 87 octanas mínimo",
  fluido_freio: "DOT 4",
  fluido_cambio: "ATF VI Mercon LV",

  // ========== Suspensão e Freios ==========
  suspensaoDianteira: "Independente, McPherson",
  suspensaoTraseira: "Independente, multibraço",
  freioDianteiro: "Disco ventilado",
  freioTraseiro: "Disco sólido",
  sistemaFreio: "ABS",
  diametroDirecao: 10.4, // m

  // ========== Desempenho e Consumo ==========
  consumo: {
    urbanoGasolina: 5.7, // km/l
    rodoviarioGasolina: 7.8, // km/l
    urbanoAlcool: 8.6, // km/l
    rodoviarioAlcool: 11.3, // km/l
  },
  autonomia: {
    urbanaGasolina: 314, // km
    rodoviarioGasolina: 429, // km
    urbanaAlcool: 473, // km
    rodoviarioAlcool: 622, // km
  },

  // ========== Tabela FIPE ==========
  fipe: {
    codigo: "007090-7",
    valor: "R$ 40.180,00",
    referencia: "Março/2026",
  },

  // ========== Plano de Revisão ==========
  planoRevisao: [
    {
      km: 10000,
      descricao: "Primeira Revisão",
      itens: [
        "Troca de óleo e filtro",
        "Verificação de níveis",
        "Inspeção de freios e pastilhas",
        "Rotação de pneus",
        "Limpeza do filtro de ar",
      ],
    },
    {
      km: 20000,
      descricao: "Segunda Revisão",
      itens: [
        "Troca de óleo e filtro",
        "Inspeção de corrente de distribuição",
        "Verificação do sistema de arrefecimento",
        "Limpeza do ar condicionado",
      ],
    },
    {
      km: 40000,
      descricao: "Terceira Revisão",
      itens: [
        "Troca de óleo e filtro",
        "Troca de filtro de ar",
        "Inspeção completa de freios",
        "Verificação de suspensão e amortecedores",
        "Inspeção de pneus",
      ],
    },
    {
      km: 60000,
      descricao: "Quarta Revisão",
      itens: [
        "Troca de óleo e filtro",
        "Revisão da corrente de distribuição",
        "Inspeção de fluidos",
      ],
    },
    {
      km: 80000,
      descricao: "Revisão Maior",
      itens: [
        "Troca de óleo e filtro",
        "Troca de filtro de ar",
        "Troca de elemento de filtro do ar condicionado",
        "Inspeção completa da suspensão",
        "Revisão do sistema de freios",
      ],
    },
  ],

  // ========== Torque de Apertos ==========
  torqueApertos: [
    {
      componente: "Velas de ignição",
      torque: "20-25 N.m",
    },
    {
      componente: "Filtro de óleo",
      torque: "12-16 N.m",
    },
    {
      componente: "Parafusos da roda",
      torque: "130 N.m",
    },
    {
      componente: "Tampas de cilindro",
      torque: "20-25 N.m",
    },
    {
      componente: "Parafusos do cárter",
      torque: "20-25 N.m",
    },
    {
      componente: "Corrente de distribuição",
      torque: "25 N.m",
    },
    {
      componente: "Corrente de distribuição (tensionador)",
      torque: "30-35 N.m",
    },
  ],

  // ========== Metadados ==========
  fonte: "fichacompleta.com.br",
  consultadoEm: new Date().toISOString(),
};

// Exemplo de resposta da API GET /api/v1/pesquisa/ficha/:veiculoId
export const mockResponseFichaTecnica = {
  success: true,
  data: mockFichaTecnicaFordFocus2011,
};

// Exemplo de progresso durante a busca assíncrona
export const mockStatusPesquisa = {
  jobId: "pesq-123456",
  status: "done" as const,
  progress: 100,
  dadosTecnicos: mockFichaTecnicaFordFocus2011,
  timestamp: new Date().toISOString(),
};

// Exemplo de status em progresso
export const mockStatusPesquisaProcessando = {
  jobId: "pesq-123456",
  status: "processing" as const,
  progress: 60,
  etapa: "Consultando FIPE...",
  timestamp: new Date().toISOString(),
};
