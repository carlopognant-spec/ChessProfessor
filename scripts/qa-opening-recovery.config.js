import config from './qa-opening-browser.config.js'

export default { ...config, testMatch: 'opening-recovery.spec.js', timeout: 120000 }
