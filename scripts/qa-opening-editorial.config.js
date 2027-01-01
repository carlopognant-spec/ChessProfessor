import config from './qa-opening-feedback.config.js'
export default { ...config, testMatch: ['opening-editorial.spec.js','opening-feedback.spec.js','integrated-ux.spec.js','repertoire-comparison.spec.js'], outputDir: '.cache/opening-editorial-results' }
