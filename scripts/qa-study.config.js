import config from './qa-opening-browser.config.js'
export default { ...config, testMatch: 'study-pages.spec.js', timeout: 120000, outputDir: '.cache/study-results' }
