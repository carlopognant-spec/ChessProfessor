import config from './qa-opening-browser.config.js'

export default { ...config, testMatch: 'opening-session.spec.js', timeout: 60000 }
