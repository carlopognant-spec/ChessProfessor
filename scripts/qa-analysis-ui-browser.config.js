import config from '../playwright.config.js'

export default { ...config, testDir: '../tests/browser', testMatch: 'analysis-ui.spec.js' }
