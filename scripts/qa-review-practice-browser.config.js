import config from '../playwright.config.js'

export default { ...config, testDir: '../tests/browser', testMatch: 'review-practice.spec.js' }
