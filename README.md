# Talvera — as crônicas de Cordhan

RPG de navegador, pensado para celular. Este é o **protótipo jogável (MVP)**:

- Criar conta, escolher a classe (Cavaleiro, Mago, Arqueiro, Assassino) e dar nome ao herói
- Energia que recarrega sozinha: 1 ponto a cada 5 minutos, máximo 100
- Floresta Sussurrante: caçar, talhar madeira, colher ervas e enfrentar o Guardião da Mata (nível 3+), com postura Oculto ou Exposto
- Loot sorteado no servidor (Básico → Lendário), com afixos e a fórmula do GDD v2
- Mochila (30 espaços) e 7 slots de equipamento, incluindo o Traje
- Vender itens, subir de nível e distribuir pontos de atributo (com botão Auto)

## Como funciona por dentro

| Parte | Onde | O que faz |
|---|---|---|
| Telas | `app/`, `components/` (Next.js) | Mostra o jogo. Não decide nada. |
| Regras | `supabase/schema.sql` (funções no Postgres) | Energia, combate, sorteio de loot, equipar, vender. |
| Banco e login | Supabase | Guarda contas, heróis e itens. |
| Hospedagem | Vercel | Coloca o site no ar. |

O navegador só consegue **ler os próprios dados** e **chamar as funções do servidor**. Ninguém consegue se dar ouro ou itens pelo console.

## Colocar no ar

1. **Supabase**: crie um projeto em <https://supabase.com>, abra **SQL Editor**, cole todo o `supabase/schema.sql` e clique em **Run**.
2. Em **Authentication → Sign In / Providers → Email**, desligue **Confirm email** (assim o jogador entra direto depois de criar a conta).
3. Em **Project Settings → API**, copie a **Project URL** e a chave **anon / publishable**.
4. **Vercel**: em <https://vercel.com/new>, importe este repositório e adicione as variáveis:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
5. Clique em **Deploy**. O link que aparecer é o jogo.

## Rodar no computador

```bash
cp .env.example .env.local   # preencha com os dados do Supabase
npm install
npm run dev                  # abre em http://localhost:3000
```

## Próximos sistemas

Ferreiro (refino), Alquimia, Taverna, Feira do Reino, Coliseu, Juramento de Linhagem (Nv. 10) e o mega-boss Gorvak.
