// ============================================================
// chart.js — Lightweight Charts wrapper
// ============================================================

const LWC = () => window.LightweightCharts;

export class TerminalChart {
  constructor({ el, rsiEl, macdEl, onCrosshair }) {
    this.el = el;
    this.rsiEl = rsiEl;
    this.macdEl = macdEl;
    this.onCrosshair = onCrosshair;
    this.type = "candles";
    this.indicators = { sma: false, ema: false, bb: false, vol: false, rsi: false, macd: false };
    this.priceLines = {};
    this._init();
  }

  _init() {
    const L = LWC();
    this.chart = L.createChart(this.el, {
      layout: { background: { type: "solid", color: "transparent" }, textColor: "#8b95a7", fontFamily: "Inter", fontSize: 11 },
      grid: { vertLines: { color: "rgba(128,128,128,0.06)" }, horzLines: { color: "rgba(128,128,128,0.06)" } },
      rightPriceScale: { borderColor: "rgba(128,128,128,0.15)", scaleMargins: { top: 0.1, bottom: 0.2 } },
      timeScale: { borderColor: "rgba(128,128,128,0.15)", timeVisible: true, secondsVisible: false },
      crosshair: {
        mode: L.CrosshairMode.Normal,
        vertLine: { color: "rgba(109,94,252,0.6)", width: 1, style: 3, labelBackgroundColor: "#6d5efc" },
        horzLine: { color: "rgba(109,94,252,0.6)", width: 1, style: 3, labelBackgroundColor: "#6d5efc" },
      },
    });
    this.mainSeries = this._makeSeries("candles");
    this.chart.subscribeCrosshairMove(param => {
      if (!param.time) { this.onCrosshair?.(null); return; }
      const d = param.seriesData.get(this.mainSeries);
      if (d) this.onCrosshair?.({ ...d, time: param.time });
    });
    new ResizeObserver(() => this._resize()).observe(this.el);
    if (this.rsiEl) {
      this.rsiChart = L.createChart(this.rsiEl, this._paneOptions());
      this.rsiSeries = this.rsiChart.addLineSeries({ color: "#00d2ff", lineWidth: 2 });
    }
    if (this.macdEl) {
      this.macdChart = L.createChart(this.macdEl, this._paneOptions());
      this.macdHist = this.macdChart.addHistogramSeries({ color: "#6d5efc" });
      this.macdLine = this.macdChart.addLineSeries({ color: "#00e676", lineWidth: 1 });
      this.macdSignal = this.macdChart.addLineSeries({ color: "#ff4d4f", lineWidth: 1 });
    }
  }

  _makeSeries(type) {
    if (type === "line") return this.chart.addLineSeries({ color: "#00d2ff", lineWidth: 2 });
    if (type === "area") return this.chart.addAreaSeries({ lineColor: "#6d5efc", topColor: "rgba(109,94,252,0.35)", bottomColor: "rgba(109,94,252,0.02)", lineWidth: 2 });
    return this.chart.addCandlestickSeries({
      upColor: "#00e676", downColor: "#ff4d4f", borderVisible: false,
      wickUpColor: "#00e676", wickDownColor: "#ff4d4f",
    });
  }

  _paneOptions() {
    const L = LWC();
    return {
      layout: { background: { type: "solid", color: "transparent" }, textColor: "#5c6577", fontFamily: "Inter", fontSize: 10 },
      grid: { vertLines: { color: "rgba(128,128,128,0.05)" }, horzLines: { color: "rgba(128,128,128,0.05)" } },
      rightPriceScale: { borderColor: "rgba(128,128,128,0.12)" },
      timeScale: { visible: false, borderColor: "rgba(128,128,128,0.12)" },
      crosshair: { mode: L.CrosshairMode.Normal },
    };
  }

  _resize() {
    this.chart.applyOptions({ width: this.el.clientWidth, height: this.el.clientHeight });
    if (this.rsiChart && this.rsiEl) this.rsiChart.applyOptions({ width: this.rsiEl.clientWidth, height: this.rsiEl.clientHeight });
    if (this.macdChart && this.macdEl) this.macdChart.applyOptions({ width: this.macdEl.clientWidth, height: this.macdEl.clientHeight });
  }

  setType(type) {
    this.type = type;
    this.chart.removeSeries(this.mainSeries);
    this.mainSeries = this._makeSeries(type);
    if (this._lastData) this.setData(this._lastData);
  }

  setData(candles) {
    this._lastData = candles;
    const data = candles.map(c => this.type === "candles"
      ? { time: c.time, open: c.open, high: c.high, low: c.low, close: c.close }
      : { time: c.time, value: c.close });
    this.mainSeries.setData(data);
    this._refreshIndicators();
  }

  updateLast(candle) {
    if (this.type === "candles") {
      this.mainSeries.update({ time: candle.time, open: candle.open, high: candle.high, low: candle.low, close: candle.close });
    } else {
      this.mainSeries.update({ time: candle.time, value: candle.close });
    }
    if (this._lastData) {
      const last = this._lastData[this._lastData.length - 1];
      if (last && last.time === candle.time) Object.assign(last, candle);
      else this._lastData.push(candle);
    }
    this._refreshIndicators();
  }

  _refreshIndicators() {
    if (!this._lastData) return;
    if (this.indicators.vol) this._computeVolume(this._lastData);
    if (this.indicators.sma) this._computeSMA(this._lastData);
    if (this.indicators.ema) this._computeEMA(this._lastData);
    if (this.indicators.bb) this._computeBB(this._lastData);
    if (this.indicators.rsi) this._computeRSI(this._lastData);
    if (this.indicators.macd) this._computeMACD(this._lastData);
  }

  _toggleIndicator(name) {
    this.indicators[name] = !this.indicators[name];
    if (!this.indicators[name]) this._removeSeries(name);
    else this._refreshIndicators();
    return this.indicators[name];
  }

  _removeSeries(name) {
    const map = {
      sma: this.smaSeries, ema: this.emaSeries,
      bbUpper: this.bbUpper, bbLower: this.bbLower, bbMid: this.bbMid,
      vol: this.volSeries,
    };
    Object.values(map).forEach(s => { if (s) { try { this.chart.removeSeries(s); } catch {} } });
    if (name === "sma") this.smaSeries = null;
    if (name === "ema") this.emaSeries = null;
    if (name === "bb") { this.bbUpper = this.bbLower = this.bbMid = null; }
    if (name === "vol") this.volSeries = null;
    if (name === "rsi" && this.rsiSeries) this.rsiSeries.setData([]);
    if (name === "macd") {
      this.macdHist?.setData([]); this.macdLine?.setData([]); this.macdSignal?.setData([]);
    }
  }

  _computeSMA(candles, period = 20) {
    if (!this.smaSeries) this.smaSeries = this.chart.addLineSeries({ color: "#ffb84d", lineWidth: 1.5, priceLineVisible: false, lastValueVisible: false });
    const data = [];
    for (let i = period - 1; i < candles.length; i++) {
      let sum = 0;
      for (let j = i - period + 1; j <= i; j++) sum += candles[j].close;
      data.push({ time: candles[i].time, value: sum / period });
    }
    this.smaSeries.setData(data);
  }

  _computeEMA(candles, period = 50) {
    if (!this.emaSeries) this.emaSeries = this.chart.addLineSeries({ color: "#00d2ff", lineWidth: 1.5, priceLineVisible: false, lastValueVisible: false });
    const k = 2 / (period + 1);
    const data = [];
    let ema = null;
    for (let i = 0; i < candles.length; i++) {
      const c = candles[i].close;
      if (i === 0) ema = c; else ema = c * k + ema * (1 - k);
      if (i >= period - 1) data.push({ time: candles[i].time, value: ema });
    }
    this.emaSeries.setData(data);
  }

  _computeBB(candles, period = 20, mult = 2) {
    if (!this.bbUpper) {
      this.bbUpper = this.chart.addLineSeries({ color: "rgba(109,94,252,0.8)", lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
      this.bbMid = this.chart.addLineSeries({ color: "rgba(109,94,252,0.5)", lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
      this.bbLower = this.chart.addLineSeries({ color: "rgba(109,94,252,0.8)", lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
    }
    const up = [], mid = [], low = [];
    for (let i = period - 1; i < candles.length; i++) {
      const slice = candles.slice(i - period + 1, i + 1);
      const mean = slice.reduce((s, c) => s + c.close, 0) / period;
      const variance = slice.reduce((s, c) => s + (c.close - mean) ** 2, 0) / period;
      const sd = Math.sqrt(variance);
      mid.push({ time: candles[i].time, value: mean });
      up.push({ time: candles[i].time, value: mean + mult * sd });
      low.push({ time: candles[i].time, value: mean - mult * sd });
    }
    this.bbUpper.setData(up);
    this.bbMid.setData(mid);
    this.bbLower.setData(low);
  }

  _computeVolume(candles) {
    if (!this.volSeries) {
      this.volSeries = this.chart.addHistogramSeries({ priceFormat: { type: "volume" }, priceScaleId: "vol", color: "rgba(0,230,118,0.4)" });
      this.chart.priceScale("vol").applyOptions({ scaleMargins: { top: 0.85, bottom: 0 } });
    }
    const data = candles.map(c => ({
      time: c.time, value: c.volume || 0,
      color: c.close >= c.open ? "rgba(0,230,118,0.45)" : "rgba(255,77,79,0.45)",
    }));
    this.volSeries.setData(data);
  }

  _computeRSI(candles, period = 14) {
    if (!this.rsiSeries) return;
    const data = [];
    let gains = 0, losses = 0;
    for (let i = 1; i < candles.length; i++) {
      const diff = candles[i].close - candles[i - 1].close;
      const gain = Math.max(0, diff);
      const loss = Math.max(0, -diff);
      if (i <= period) {
        gains += gain; losses += loss;
        if (i === period) {
          const rs = gains / (losses || 1e-9);
          data.push({ time: candles[i].time, value: 100 - 100 / (1 + rs) });
        }
      } else {
        gains = (gains * (period - 1) + gain) / period;
        losses = (losses * (period - 1) + loss) / period;
        const rs = gains / (losses || 1e-9);
        data.push({ time: candles[i].time, value: 100 - 100 / (1 + rs) });
      }
    }
    this.rsiSeries.setData(data);
  }

  _computeMACD(candles) {
    if (!this.macdLine) return;
    const ema = (period) => {
      const k = 2 / (period + 1);
      const out = []; let e = candles[0].close;
      for (const c of candles) { e = c.close * k + e * (1 - k); out.push({ time: c.time, value: e }); }
      return out;
    };
    const e12 = ema(12), e26 = ema(26);
    const macd = e12.map((p, i) => ({ time: p.time, value: p.value - e26[i].value }));
    const k = 2 / 10; let sig = macd[0].value;
    const signal = macd.map(p => { sig = p.value * k + sig * (1 - k); return { time: p.time, value: sig }; });
    const hist = macd.map((p, i) => ({
      time: p.time, value: p.value - signal[i].value,
      color: p.value >= signal[i].value ? "rgba(0,230,118,0.55)" : "rgba(255,77,79,0.55)",
    }));
    this.macdLine.setData(macd);
    this.macdSignal.setData(signal);
    this.macdHist.setData(hist);
  }

  setPriceLine(key, price, options) {
    if (price == null) { this.removePriceLine(key); return; }
    this.removePriceLine(key);
    this.priceLines[key] = this.mainSeries.createPriceLine({
      price, color: options.color || "#ffb84d", lineWidth: 1, lineStyle: 2,
      axisLabelVisible: true, title: options.title || key,
    });
  }
  removePriceLine(key) {
    if (this.priceLines[key]) {
      try { this.mainSeries.removePriceLine(this.priceLines[key]); } catch {}
      delete this.priceLines[key];
    }
  }
  clearPriceLines() { Object.keys(this.priceLines).forEach(k => this.removePriceLine(k)); }
  toggleFullscreen() {
    if (!document.fullscreenElement) this.el.requestFullscreen?.();
    else document.exitFullscreen?.();
  }
  scrollToRealtime() { this.chart.timeScale().scrollToRealTime(); }
}