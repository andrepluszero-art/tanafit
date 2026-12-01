# TanaFit

App per allenarsi in casa: schede generate o personali, cardio, stima delle kcal e messaggi motivazionali per la tua chat. Si usa dal browser del telefono come una app (PWA) e funziona anche offline.

## Privacy

- I dati restano sul tuo telefono (IndexedDB), niente account, niente server.
- Nessun tracciamento, nessuna richiesta di rete durante l'uso.
- Fai ogni tanto un backup dalle impostazioni: il telefono può cancellare i dati del browser.

## Installazione sul telefono

- iPhone: apri l'indirizzo con Safari, Condividi, "Aggiungi alla schermata Home".
- Android: apri l'indirizzo con Chrome, menu, "Installa app".

## Sviluppo

```sh
corepack pnpm install --ignore-scripts
corepack pnpm dev
corepack pnpm lint && corepack pnpm typecheck && corepack pnpm test && corepack pnpm build
```

## Crediti

Vedi [NOTICE.md](NOTICE.md). Licenza MIT (vedi `LICENSE`).
