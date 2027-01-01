import config from '../playwright.config.js'

export default { ...config, testDir: '../tests/browser', testMatch: ['rea-ux-fixes.spec.js', 'review-practice.spec.js'] }
