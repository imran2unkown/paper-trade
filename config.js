// ============================================================
// config.js — central configuration
// ============================================================

export const CONFIG = {
  FINNHUB_KEY: "",       // https://finnhub.io/register (optional)
  STARTING_BALANCE: 100000,
  DEFAULT_LEVERAGE: 10,
  DEFAULT_SPREAD_PIPS: 1.2,
  SLIPPAGE_BPS: 2,
  MARGIN_CALL_LEVEL: 100,
  LIQUIDATION_LEVEL: 50,
  TICK_FLASH_MS: 350,
  RECONNECT_BASE_MS: 800,
  RECONNECT_MAX_MS: 15000,
  ALERT_SOUND: true,
  DEFAULT_TIMEFRAME: "15m",
  DEFAULT_CHART_TYPE: "candles",
  MAX_CANDLES: 500,
  BINANCE_WS: "wss://stream.binance.com:9443/ws",
  BINANCE_REST: "https://api.binance.com/api/v3",
  FINNHUB_WS: "wss://ws.finnhub.io",
  FINNHUB_REST: "https://finnhub.io/api/v1",
};

export const SYMBOLS = {
  "BTCUSDT":       { id: "BTCUSDT",       name: "BTC/USDT", category: "Crypto", feed: "binance", pipSize: 1,      precision: 2, contractSize: 1,      isJpy: false },
  "ETHUSDT":       { id: "ETHUSDT",       name: "ETH/USDT", category: "Crypto", feed: "binance", pipSize: 0.1,    precision: 2, contractSize: 1,      isJpy: false },
  "SOLUSDT":       { id: "SOLUSDT",       name: "SOL/USDT", category: "Crypto", feed: "binance", pipSize: 0.01,   precision: 3, contractSize: 1,      isJpy: false },
  "BNBUSDT":       { id: "BNBUSDT",       name: "BNB/USDT", category: "Crypto", feed: "binance", pipSize: 0.1,    precision: 2, contractSize: 1,      isJpy: false },
  "XRPUSDT":       { id: "XRPUSDT",       name: "XRP/USDT", category: "Crypto", feed: "binance", pipSize: 0.0001, precision: 4, contractSize: 1,      isJpy: false },
  "OANDA:EUR_USD": { id: "OANDA:EUR_USD", name: "EUR/USD",  category: "Forex",  feed: "finnhub", pipSize: 0.0001, precision: 5, contractSize: 100000, isJpy: false },
  "OANDA:GBP_USD": { id: "OANDA:GBP_USD", name: "GBP/USD",  category: "Forex",  feed: "finnhub", pipSize: 0.0001, precision: 5, contractSize: 100000, isJpy: false },
  "OANDA:USD_JPY": { id: "OANDA:USD_JPY", name: "USD/JPY",  category: "Forex",  feed: "finnhub", pipSize: 0.01,   precision: 3, contractSize: 100000, isJpy: true  },
  "OANDA:AUD_USD": { id: "OANDA:AUD_USD", name: "AUD/USD",  category: "Forex",  feed: "finnhub", pipSize: 0.0001, precision: 5, contractSize: 100000, isJpy: false },
  "OANDA:USD_CAD": { id: "OANDA:USD_CAD", name: "USD/CAD",  category: "Forex",  feed: "finnhub", pipSize: 0.0001, precision: 5, contractSize: 100000, isJpy: false },
  "OANDA:USD_CHF": { id: "OANDA:USD_CHF", name: "USD/CHF",  category: "Forex",  feed: "finnhub", pipSize: 0.0001, precision: 5, contractSize: 100000, isJpy: false },
  "OANDA:NZD_USD": { id: "OANDA:NZD_USD", name: "NZD/USD",  category: "Forex",  feed: "finnhub", pipSize: 0.0001, precision: 5, contractSize: 100000, isJpy: false },
  "OANDA:EUR_GBP": { id: "OANDA:EUR_GBP", name: "EUR/GBP",  category: "Forex",  feed: "finnhub", pipSize: 0.0001, precision: 5, contractSize: 100000, isJpy: false },
  "OANDA:XAU_USD": { id: "OANDA:XAU_USD", name: "XAU/USD",  category: "Metals", feed: "finnhub", pipSize: 0.1,    precision: 2, contractSize: 100,    isJpy: false },
  "USD/KES":       { id: "USD/KES",       name: "USD/KES",  category: "Forex",  feed: "sim",     pipSize: 0.01,   precision: 3, contractSize: 100000, isJpy: false, seedPrice: 129.15 },
};

export const DEFAULT_WATCHLIST = [
  "BTCUSDT", "ETHUSDT", "SOLUSDT",
  "OANDA:EUR_USD", "OANDA:GBP_USD", "OANDA:USD_JPY",
  "OANDA:XAU_USD", "USD/KES",
];

export const SIM_SEEDS = {
  "OANDA:EUR_USD": 1.0850, "OANDA:GBP_USD": 1.2720, "OANDA:USD_JPY": 156.40,
  "OANDA:AUD_USD": 0.6650, "OANDA:USD_CAD": 1.3650, "OANDA:USD_CHF": 0.9050,
  "OANDA:NZD_USD": 0.6120, "OANDA:EUR_GBP": 0.8530, "OANDA:XAU_USD": 2350.00,
  "USD/KES": 129.15, "BTCUSDT": 65000, "ETHUSDT": 3200, "SOLUSDT": 150,
  "BNBUSDT": 580, "XRPUSDT": 0.55,
};

export const TIMEFRAMES = [
  { id: "1m",  label: "1m",  binance: "1m",  seconds: 60 },
  { id: "5m",  label: "5m",  binance: "5m",  seconds: 300 },
  { id: "15m", label: "15m", binance: "15m", seconds: 900 },
  { id: "1H",  label: "1H",  binance: "1h",  seconds: 3600 },
  { id: "4H",  label: "4H",  binance: "4h",  seconds: 14400 },
  { id: "1D",  label: "1D",  binance: "1d",  seconds: 86400 },
];