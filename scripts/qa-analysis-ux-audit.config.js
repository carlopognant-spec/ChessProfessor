import config from '../playwright.config.js'
export default { ...config, testDir: '../tests/browser', webServer: undefined, testMatch: 'analysis-ux-audit.spec.js' }
