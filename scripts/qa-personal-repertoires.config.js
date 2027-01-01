import config from './qa-opening-srs.config.js'
export default { ...config, testMatch: ['personal-repertoires.spec.js', 'opening-session.spec.js', 'opening-srs.spec.js'], outputDir: '.cache/personal-repertoires-results' }
