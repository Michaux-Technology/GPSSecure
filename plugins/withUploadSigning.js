// Les bundles destinés au Play Store sont signés avec la clé de credentials/ (hors du dossier
// android/, qui est régénéré). Les APK gardent la clé de test et s'installent comme avant.
const { withAppBuildGradle } = require('expo/config-plugins');

const BLOCK = `
// upload-signing
if (gradle.startParameter.taskNames.any { it.toLowerCase().contains("bundle") }) {
    def propsFile = rootProject.file("../credentials/upload.properties")
    if (!propsFile.exists()) throw new GradleException("Clé de signature absente : " + propsFile)
    def props = new Properties()
    propsFile.withInputStream { props.load(it) }
    android.signingConfigs {
        upload {
            storeFile rootProject.file("../credentials/upload.keystore")
            storePassword props["password"]
            keyAlias "upload"
            keyPassword props["password"]
        }
    }
    android.buildTypes.release.signingConfig android.signingConfigs.upload
}
`;

module.exports = (config) =>
  withAppBuildGradle(config, (cfg) => {
    if (!cfg.modResults.contents.includes('// upload-signing')) cfg.modResults.contents += BLOCK;
    return cfg;
  });
