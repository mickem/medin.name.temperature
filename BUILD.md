# Building, deploying and releasing

Developer notes for the Homey Temperature Manager app. For what the app does, see the [README](README.md).

## Building the project

This is a standard [Homey SDK3](https://apps.developer.homey.app/) app written in TypeScript.
The Homey CLI compiles it automatically (into `.homeybuild/`) when you run or publish it.

You need [Node.js](https://nodejs.org/en/download/) and the Homey CLI (`npm install -g homey`). Then:

```
npm install
npm test            # run the unit tests
npm run lint        # type-check
homey app run       # build and run on your Homey
homey app validate --level publish
```

Layout:

* `.homeycompose/` – app manifest and flow cards (`homey` generates `app.json` from these, do not edit `app.json` by hand)
* `app.ts`, `api.ts` – app entry point and the web API used by the settings page
* `lib/` – the temperature manager itself
* `drivers/` – the virtual zone thermometers
* `settings/` – the settings page (plain HTML/JS)
* `locales/` – translations (managed through POEditor)
* `tests/` – jest unit tests

## Deploying to your own Homey

To try a build on your Homey without publishing it:

```
homey login         # once, with your Athom account
homey app run       # runs the app with live logs; it is removed again when you stop it (Ctrl+C)
homey app install   # installs it permanently instead
```

`homey app run --remote` runs the app on the Homey itself instead of streaming from your computer, which is closer to how it will behave once installed.

## Releasing a new version

Publishing requires the Athom account that owns the `name.medin.temperatures` app ID.

1. **Test it** on your own Homey with `homey app run` (see above).
2. **Bump the version and write the changelog entry:**
   ```
   homey app version patch    # or minor / major
   ```
   This updates the version in `.homeycompose/app.json` and `app.json`, and asks for a changelog message which it adds to `.homeychangelog.json` (shown to users in the App Store). You can also pass it directly, with translations: `--changelog.en "Fixed X" --changelog.sv "Fixade X"`.
   Make sure `version` in `package.json` matches, then commit. (`--commit` makes the CLI create the commit and a version tag for you, in which case you can skip step 6.)
3. **Check it:**
   ```
   npm test
   npm run lint
   homey app validate --level publish
   ```
4. **Upload the build:**
   ```
   homey app publish
   ```
   This uploads a new build as a draft; nothing is released yet.
5. **Release it** from the [Homey Developer Tools](https://tools.developer.homey.app):
   * **Test** – release the build to a test channel and share the test link with a few users. No review needed.
   * **Live** – submit the build for certification. When Athom has approved it, publish it to the App Store.

   Because the app uses the `homey:manager:api` permission, certification gets a more thorough review and may take longer than usual.
6. **Tag the release** so the source for each store version is easy to find:
   ```
   git tag v<version>
   git push --tags
   ```
