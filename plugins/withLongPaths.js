// Sous Windows, le ninja fourni avec CMake 3.22 échoue sur les chemins de plus de 260 caractères.
// CMake 3.31 (paquet officiel du SDK Android) les gère si les chemins longs sont activés dans Windows.
const { withAppBuildGradle } = require('expo/config-plugins');

module.exports = (config) =>
  withAppBuildGradle(config, (cfg) => {
    if (!cfg.modResults.contents.includes('// long-paths')) {
      cfg.modResults.contents +=
        '\n// long-paths\nif (System.getProperty("os.name").toLowerCase().contains("windows")) {\n' +
        '    android.externalNativeBuild.cmake.version = "3.31.6"\n}\n';
    }
    return cfg;
  });
