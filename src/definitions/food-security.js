// Forecast tuning, not consumption or production balance. Values are simulation days.
export const foodSecurity=Object.freeze({
 historyDays:7,
 trendMinimumIntervals:3,
 alertRunwayDays:4,
 alertShortfallShare:.25,
 alertShortageDays:3,
 recoveryBufferDays:7,
 recoveryFedDays:7,
 lowReserveShare:.25
});
