# AetherQuant Terminal

AI-Powered Cryptocurrency Market Intelligence, Quantitative Analysis & Price Prediction Platform.

## Architecture Overview
- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Recharts, Lucide Icons.
- **Backend**: Node.js, Express, WebSocket (`/ws/market`), Drizzle ORM + Cloud SQL (PostgreSQL), Firebase Auth.
- **Market Data Providers**: Multi-provider abstraction (Binance Spot/Vision + WebSocket, Bybit Spot & Linear Perpetuals + WebSocket, CoinGecko Markets/Global, CryptoCompare fallback, Alternative.me Fear & Greed).
- **Quantitative Engine (`server/quant/`)**:
  - Trend, Momentum, Volatility, and Volume indicators (`indicators.ts`).
  - Smart Money Concepts: BOS, CHoCH, FVGs, Order Blocks, Liquidity Sweeps, Supply/Demand, Fibonacci (`smc.ts`).
  - Derivatives & Order Flow + Explicitly Labeled Estimated Liquidation Clusters (`derivatives.ts`).
  - Walk-Forward Out-of-Sample Forecasting (`LightGBM-GBDT`, `XGBoost-Reg`, `CatBoost-Sym`, `RandomForest`, `ARIMA`, weighted `Ensemble`) across 10 horizons (`15m`–`30d`) (`forecasting.ts`).
  - Transparent `-100` to `+100` Deterministic Signal Engine (`signals.ts`).
- **AI Intelligence (`server/services/aiService.ts`)**: Configurable OpenAI-compatible API (`API_BASE_URL`, `API_KEY`, `MODEL_NAME`) or server-side `@google/genai` (`gemini-4-hydrogen`) with structured JSON validation and token/cost logging.

## Local Development & Verification
1. Install dependencies: `npm install`
2. Run automated quantitative tests: `npm test`
3. Type-check: `npm run lint`
4. Build frontend: `npm run build`
5. Start full-stack server on port 3000: `npm run dev`
