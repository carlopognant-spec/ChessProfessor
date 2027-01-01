import config from './qa-repertoire-comparison.config.js'
export default { ...config, testMatch: 'integrated-ux.spec.js', timeout: 120000, outputDir: '.cache/integrated-ux-results' }
