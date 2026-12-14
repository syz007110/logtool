'use strict';

const GeoCountry = require('../models/geo_country');
const GeoRegion = require('../models/geo_region');
const DeviceSeries = require('../models/device_series_dict');

const listSeries = () => DeviceSeries.findAll({
  where: { is_active: true },
  order: [['sort_order', 'ASC'], ['id', 'ASC']]
});

const listCountries = () => GeoCountry.findAll({
  where: { status: true },
  order: [['country_name', 'ASC'], ['country_code', 'ASC']]
});

const listRegions = countryCode => GeoRegion.findAll({
  where: { country_code: countryCode, status: true },
  order: [['region_name', 'ASC'], ['id', 'ASC']]
});

module.exports = { listSeries, listCountries, listRegions };
