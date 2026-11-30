# Dragons And Dungeons — agent notes

Read `BUILD_SPEC.md` first. It is the source of truth for scope, stack and data model.

- Stack: Vite + React 18 + TypeScript (strict) + Dexie (IndexedDB) + react-konva + Zustand + Zod + Vitest.
- Commands: `npm install`, `npm run dev`, `npm run build`, `npm test`.
- All records carry `campaignId`; never query across campaigns except for the Compendium (campaignId = "srd" or the campaign for homebrew).
- Mentions syntax in any text field: `@[Display Name](type:id)`.
- Keep table actions to one or two taps. Test at 375 px width.
- Don't add network calls at runtime. Don't bundle non-SRD content.
