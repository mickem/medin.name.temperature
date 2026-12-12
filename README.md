# Homey Temperature Manager

Homey temperature manager is an app designed to make it easy to manage temperature inside your home.
You can set thresholds and get alerts whenever the tempertature in a zone goes outside the thresholds.
There is also cards for when the termperature in a zone changes as well as when the minimum and maximum of a zone is changed.

## Supported Devices

* Any device that reports temperature, i.e. Fibaro Motion Sensor, Aeotec MultiSensor, Xiaomi Aqara Thermometer etc.

## How do I get it to work?
* Configure which zones and devices should be monitored on the settings page.
* Add a flow with the desired actions when the toowarm and toocold alarms are triggered.
* Detailed instructions can be found on the Instructions tab in the apps settings.
* You can also add virtual thermometers (Add new device select temerpature manager).

## Need Help, Have questions or remarks?

## Roadmap
This is an early beta version, so currently the features are limited but basic functionality is there and the app is usable.
Some things which are planne din the near future are:

* Configure indivdual temperature bounds for zones
* notification for when temperature gos out of bounds

## Donate
If you like the app, consider buying me a beer!  
[![Paypal donate][pp-donate-image]][pp-donate-link]

## Changelog

### Version 1.0
* Application released

### Verison 1.1
* Internationalization
* Virtual thermometers


## Help out

### Translations

The project translations are managed at https://poeditor.com/join/project/frV5jaW4lg
You can add languages and help out with translations there.

### Building the project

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

### Deploying to your own Homey

To try a build on your Homey without publishing it:

```
homey login         # once, with your Athom account
homey app run       # runs the app with live logs; it is removed again when you stop it (Ctrl+C)
homey app install   # installs it permanently instead
```

`homey app run --remote` runs the app on the Homey itself instead of streaming from your computer, which is closer to how it will behave once installed.

### Releasing a new version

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

[pp-donate-link]: https://www.paypal.me/michaelmedin
[pp-donate-image]: https://www.paypalobjects.com/webstatic/en_US/i/btn/png/btn_donate_92x26.png
