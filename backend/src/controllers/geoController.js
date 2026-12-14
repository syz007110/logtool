const dictionaries = require('../services/deviceDictionaryService');

async function listCountries(req, res) {
  try {
    const countries = await dictionaries.listCountries();
    res.json({ items: countries.map(country => ({
      code: country.country_code, name: country.country_name, nameEn: country.country_name_en ?? null
    })) });
  } catch (error) {
    res.status(500).json({ code: 'INTERNAL_ERROR', message: req.t('shared.operationFailed') });
  }
}

async function listRegions(req, res) {
  const { countryCode } = req.query;
  if (typeof countryCode !== 'string' || !/^[A-Z0-9]{2,16}$/i.test(countryCode.trim())) {
    return res.status(400).json({ code: 'INVALID_INPUT', message: 'countryCode is required' });
  }
  try {
    const regions = await dictionaries.listRegions(countryCode.trim().toUpperCase());
    const items = regions.map(region => ({
      id: region.id, code: region.region_code, name: region.region_name, nameEn: region.region_name_en ?? null
    }));
    res.json({ items, usesUndividedRegion: items.length === 1 && items[0].code === '00' });
  } catch (error) {
    res.status(500).json({ code: 'INTERNAL_ERROR', message: req.t('shared.operationFailed') });
  }
}

module.exports = { listCountries, listRegions };
