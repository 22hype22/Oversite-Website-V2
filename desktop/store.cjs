// Builds the Microsoft Store package (dist/OversiteCAD-Store.appx). store.json holds the three values Partner Center shows under Product
// management, Product identity. Until they are filled in it builds a test package that only installs on a machine that trusts the test certificate.
const { build, Platform } = require('electron-builder'), id = require('./store.json'), real = !!(id.identityName && id.publisher && id.publisherDisplayName);
const appx = { ...require('./package.json').build.appx, identityName: real ? id.identityName : 'Oversite.OversiteCADTest', publisher: real ? id.publisher : 'CN=Oversite Test', publisherDisplayName: real ? id.publisherDisplayName : 'Oversite', artifactName: 'OversiteCAD-Store.${ext}' };
build({ targets: Platform.WINDOWS.createTarget('appx'), publish: 'never', config: { ...require('./package.json').build, appx } }).then(f => console.log(real ? 'store package' : 'TEST package', f)).catch(e => { console.error(e); process.exit(1); });
