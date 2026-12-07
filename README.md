# Moses Samuel Portfolio

A static portfolio website with a private picture manager backed by Netlify Functions and Netlify Blobs.

## Deploy and enable the manager

1. Push this repository to GitHub.
2. In Netlify, choose **Add new site → Import an existing project** and connect this GitHub repository. Do not deploy by drag-and-drop: Netlify must build from the repository so it can install the function dependency in `package.json`.
3. In the Netlify site, open **Site configuration → Environment variables** and add `ADMIN_PASSCODE` with a long private passcode. Ensure the variable is available to Functions.
4. Trigger a new deploy so the function receives the variable.
5. Open `https://<your-netlify-site>/mos-studio-x7k2/` and sign in. Bookmark the address.

The manager is not linked from the public site and is marked `noindex`; the passcode is its actual access protection. Use HTTPS and do not share the passcode. Failed sign-ins are rate-limited per IP. The server issues a short-lived, HTTP-only session cookie and stores changes in Netlify Blobs.

## Use the manager

- Edit titles and categories; use the arrows to reorder work.
- Replace images, add multiple new images, or change the profile photo.
- Remove work and click **Save changes** to publish edits.
- **Reset to original** deletes saved edits and uses `content/portfolio.json` again.

Images are resized in your browser and uploaded to private Netlify Blobs storage. The visitor-facing site loads saved content from `/api/portfolio`, falling back to `content/portfolio.json` if no changes have been saved or the API is unavailable. Changes made in the manager are separate from files committed to GitHub; use **Reset to original** to make committed defaults visible again.

## Change the secret URL

Rename the `mos-studio-x7k2` folder and update its matching path in `netlify.toml`. Commit and push the changes. The manager URL is the renamed folder path. The path is not a substitute for the passcode.

## Local development

```sh
npm install
# Set ADMIN_PASSCODE in a local .env file (never commit it)
npx netlify dev
```

The manager backend and persistent storage require Netlify Functions/Blobs. Opening the public `index.html` directly still works with the default portfolio JSON.

## Download

Download the project ZIP from GitHub: https://github.com/samuelmosesdev/Moses-Samuel-Portfolio/archive/refs/heads/main.zip
