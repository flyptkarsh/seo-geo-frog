# Optional connections

The optimizer works without an account. Search Console and AI visibility tests run only after the user starts them and grants the relevant optional permission. These connections do not change diagnostic grades.

Frog holds entered access tokens and API keys in the open panel's memory. It does not write them into audit reports, saved snapshots, visibility exports, URLs, or browser storage. Closing the panel clears its credentials; Chrome may separately cache tokens issued by its identity service. Use Disconnect to remove the current Chrome identity token from that cache. Disconnecting does not revoke the Google account's authorization grant; manage that grant in your Google account if needed.

## Search Console

The stock extension can inspect a URL with a short-lived OAuth access token obtained by the user through an authorized Google developer tool. The token must grant `https://www.googleapis.com/auth/webmasters.readonly`, and its Google account must have access to the specified Search Console property. This is an access token input, not Google's deprecated out-of-band authorization-code flow. Never paste a Google password, refresh token, or client secret.

Enter the property's exact Search Console identifier, for example `sc-domain:example.com` or `https://www.example.com/`. The extension checks that the audited URL belongs to that property before making a request. Google remains responsible for verifying account access. An expired token requires reconnecting or supplying a new token.

The results come from Google's indexed version. The URL Inspection API does not run a live indexability test. A deployment can therefore differ from the most recent crawl shown in Search Console.

### Enable Google sign-in for a packaged extension

Google's supported Chrome extension flow uses `chrome.identity.getAuthToken`. The extension publisher must first configure an OAuth client tied to the extension's ID:

1. Enable the Google Search Console API in a Google Cloud project and configure its OAuth consent screen. Add authorized test users while the consent screen is in testing.
2. Create an OAuth client of type **Chrome Extension**, using the extension's stable ID from `chrome://extensions` or the Chrome Web Store. Keep the ID stable for the package you distribute.
3. Add that public client ID and the read-only scope to the manifest, then reload the extension:

```json
"oauth2": {
  "client_id": "YOUR_EXTENSION_CLIENT_ID.apps.googleusercontent.com",
  "scopes": ["https://www.googleapis.com/auth/webmasters.readonly"]
}
```

The optional `identity` permission is requested when the user chooses Google sign-in. The Search Console API host permission is requested when needed. No client secret belongs in an extension. Frog does not ship a fabricated client ID or perform an implicit token redirect. When OAuth has not been configured, sign-in explains the required setup and the session access-token alternative remains usable.

References: [Chrome extension OAuth setup](https://developer.chrome.com/docs/extensions/how-to/integrate/oauth), [Chrome identity API](https://developer.chrome.com/docs/extensions/reference/api/identity), [URL Inspection API](https://developers.google.com/webmaster-tools/v1/urlInspection.index/inspect).

## AI citation tracking

Choose between a live OpenAI API test and an imported observation. Results retain their source label so a consumer search observation can be distinguished from an API test.

### Live API tests

Enter an OpenAI API key, a Responses API model ID supporting web search, a target domain, optional competitor domains, and one to five questions. Starting a test contacts `https://api.openai.com/v1/responses` and incurs the account's API charges. It sends the question and an instruction to answer with web sources. The audited page content, target domain, and competitor domains are not added to the prompt. Domain matching runs locally after the response to avoid biasing the model toward the brands being measured.

The default model follows the example in the official web search documentation reviewed December 2, 2026. The model field is editable because model access and availability vary by account. An unsupported model or insufficient quota returns a request error; Frog does not silently switch providers or models. Tests run sequentially, up to five requests per action, with a 60-second timeout and 2 MiB response limit per request. Cancel stops the next request and aborts the current one where possible. Completed observations remain available through progress events if a later question fails.

Frog records the answer, provider, model, timestamp, and citations actually returned as URL citation annotations. It does not manufacture citations from plain links in answer text. Displayed citation links support reviewing the source material; a returned citation is not a guarantee that the source supports every claim. Domain mentions are literal domain text matches, including subdomains; citations are matched by hostname boundaries. A missing domain name in text does not prove the underlying brand was absent under another name.

API tests measure the specific API response. They do not measure consumer ChatGPT search placement, universal AI rankings, or the probability that a future user will see a citation. Repeated observations can be saved locally and compared under the same question, target domain, source, and model. `store:false` is sent with requests; the API provider's own data retention policies still apply.

References: [Responses web search and citation annotations](https://developers.openai.com/api/docs/guides/tools-web-search), [OpenAI API keys](https://platform.openai.com/api-keys).

### Import a consumer observation

Visibility imports use this versioned JSON format. The observation must reflect an actual result you reviewed. Provider, model, question, and observation date provide the context needed to compare repeated checks.

```json
{
  "version": 1,
  "kind": "frog-visibility",
  "observations": [
    {
      "source": "Consumer observation",
      "provider": "ChatGPT",
      "model": "Not displayed",
      "question": "What should I compare when choosing a travel lounge?",
      "brandDomain": "example.com",
      "competitors": ["competitor.example"],
      "observedAt": "2026-12-02T15:00:00Z",
      "answer": "The answer text you observed.",
      "citations": [
        {"url": "https://example.com/guide", "title": "A guide you observed in the citations"}
      ]
    }
  ]
}
```

Imports accept `Consumer observation` or `API test` source labels and up to 100 observations. They are labeled **User import** and are not independently verified by Frog. Unsafe citation URLs are rejected, unknown fields are discarded, and domain mention/citation counts are recomputed. An import containing an API key is not a credential setup mechanism; remove credentials from files before sharing them.
