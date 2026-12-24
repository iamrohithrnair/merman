const calibration = () => {
  let x = 0
  const start = performance.now()
  for (let i = 0; i < 100000; i++) x = (x + Math.sqrt(i)) % 97
  return performance.now() - start
}

export const timeBudget = (ms: number) => {
  const fastest = Math.min(calibration(), calibration(), calibration())
  return ms * Math.max(1, Math.min(3, fastest / 4.2))
}
