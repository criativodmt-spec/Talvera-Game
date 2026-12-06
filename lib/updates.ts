// Notas de update do Talvera. A mais nova fica sempre em primeiro.
// Cada atualização publicada ganha uma entrada aqui (1.0.1, 1.0.2, 1.0.3…)
// e aparece no Diário do herói com o sino balançando.

export interface UpdateNote {
  version: string;
  date: string; // AAAA-MM-DD
  title: string;
  items: string[];
}

export const UPDATES: UpdateNote[] = [
  {
    version: "1.0.3",
    date: "2026-12-06",
    title: "PvP: emboscadas, Arena e Linhagem",
    items: [
      "O Vale Central é zona segura. Nos mapas de farm (como a Floresta Sussurrante) o PvP é aberto.",
      "Quem farma Exposto pode ser emboscado por outros jogadores. O farm automático conta como Exposto. Quem farma Oculto fica imune.",
      "Novo botão \"Caçar jogadores\" na Floresta: mostra quem está Exposto com até 3 níveis de diferença. Cada emboscada custa 8 de energia e você só pode atacar o mesmo jogador a cada 15 minutos.",
      "A luta é por turnos, golpe a golpe, decidida pelo poder, atributos e classe. Quem vence a emboscada leva 30% do loot da rodada da vítima. Quem se defende fica protegido até o fim da rodada.",
      "Vingança: se alguém te emboscar, você pode devolver em até 24 h sem gastar energia e com XP em dobro.",
      "Taverna (nível 10): jure sua Linhagem. Infâmia leva 40% do loot nas emboscadas e ganha ouro extra por gank. Honra ganha ouro extra ao repelir emboscadas e ao se vingar.",
      "Arena de X1 na Taverna (nível 10): desafie um herói pelo nome, valendo ouro ou só ranking. Na Arena ninguém sai ferido. Ranking com os 10 melhores.",
    ],
  },
  {
    version: "1.0.2",
    date: "2026-12-05",
    title: "Itens por classe e avisos do Vale",
    items: [
      "Armas agora têm classe: espada, machado e escudo são do Cavaleiro; cajado do Mago; arco do Arqueiro; adaga do Assassino.",
      "Toda arma vem com pelo menos um atributo da classe dela. Só a classe dona equipa a arma; as outras podem guardar ou vender (em breve na Feira).",
      "Armaduras servem para todos. Na mochila, um selinho mostra a classe que cada item favorece, e os bons para você ficam com borda verde.",
      "Balões de \"!\" nos prédios do Vale e na Feira mostram em que nível cada um libera: Alquimia 3, Ferreiro 5, Artesão 7, Feira 8, Taverna 10.",
    ],
  },
  {
    version: "1.0.1",
    date: "2026-12-05",
    title: "Sino de notificações",
    items: [
      "O sino do Diário do herói balança quando chega notificação nova.",
      "Um número no sino mostra quantas novidades você ainda não viu. Toque nele para abrir o Diário completo.",
      "As notas de update agora chegam pelo Diário a cada versão nova do jogo.",
    ],
  },
  {
    version: "1.0.0",
    date: "2026-12-05",
    title: "Música, sons de combate e farm automático",
    items: [
      "Trilha sonora própria: música animada no Vale e mais rápida e dramática na Floresta.",
      "Botão de música no topo das telas e painel de volume no Vale.",
      "Sons de golpe por classe: espada do Cavaleiro, magia do Mago, arco do Arqueiro e adaga do Assassino.",
      "Farm automático na Floresta: o herói repete a ação, coleta e guarda o loot na mochila sozinho.",
      "Rendimento: exposto 100%, oculto 50%, automático 25%.",
    ],
  },
];

export const CURRENT_VERSION = UPDATES[0].version;
