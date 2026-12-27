# Translation Status

All ten files in `src/i18n/locales/` have the same keys. `src/i18n/locales.test.ts` checks this on
every test run, so there is no list of open work to keep here.

## What the test checks

- Every file has every key of `en.json`, and no other key.
- A key used with `count` has all plural forms of its language, or one text for every number.
- The `{{placeholders}}` are the same in every file, and no text is empty.
- Every key the code uses is in `en.json`, with the same words as the `defaultValue` in the code.

## Rules

- `en.json` is the source. Add a new key there and in the other nine files in the same change.
- Use `t('key', { defaultValue: 'English text' })`. Outside React hooks, use `safeText` from
  `src/i18n/safeText.ts`.
- Keys built at run time (`providerErrors.<kind>`, `domains.<domain>`, `licenses.<type>`) are not
  found by the test, except the provider errors. Search for the prefix before you remove one.
- Arabic runs right to left. Use logical classes (`ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`,
  `text-start`). Rows of the virtual tables, centred elements and the title bar stay physical.

## Still in English

- Messages the sync and the fetchers write (progress lines and the reason a source gives).
- Console log lines, and texts for agents over MCP.
- Debug buttons that only show in development.

The translations were not written by native speakers. Corrections are welcome.
