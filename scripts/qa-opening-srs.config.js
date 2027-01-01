import config from './qa-opening-browser.config.js'

export default { ...config, testMatch: 'opening-srs.spec.js', use: { ...config.use, timezoneId: 'Europe/Rome' } }
