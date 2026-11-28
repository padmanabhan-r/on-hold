# On Hold

An assistant that waits on customer-service calls for you and brings you in when a real person answers.

Work in progress.

## Run the web app on your phone

The web app plays recorded demo calls in the browser, so it needs no keys and no server. A phone needs HTTPS for the service worker and notifications, which a Cloudflare quick tunnel gives the dev server. Install `cloudflared` first; the tunnel needs no Cloudflare account.

In one terminal, start the dev server:

```sh
pnpm install
pnpm --filter @on-hold/web dev --port 5173 --strictPort
```

In a second terminal, start the tunnel:

```sh
cloudflared tunnel --url http://localhost:5173
```

Open the `https://…trycloudflare.com` address it prints on your phone. The address changes each time the tunnel starts. Besides `localhost` and IP addresses, which Vite always accepts, the dev server accepts only `*.trycloudflare.com` host names.

**Warning:** while the tunnel runs, anyone with the URL can load the dev server. Stop the tunnel (Ctrl+C) when you are done.

## Credits

The menu map is drawn with [React Flow](https://reactflow.dev) (`@xyflow/react`, MIT licence). Its attribution badge is hidden in the app, which the React Flow maintainers allow for non-commercial projects ([discussion](https://github.com/xyflow/xyflow/discussions/3369)); this line credits it instead. The app's typeface is Archivo (SIL Open Font License), self-hosted from `@fontsource-variable/archivo`.
