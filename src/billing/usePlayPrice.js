// The unlock's price from the Play listing (already in the buyer's currency
// and format), or null outside the Android app / before it loads.
import { useEffect, useState } from 'react'
import { getPlayProPrice, isPlayBillingAvailable } from './playBilling.js'

export function usePlayPrice() {
  const [price, setPrice] = useState(null)
  useEffect(() => {
    if (!isPlayBillingAvailable()) return
    let live = true
    getPlayProPrice().then((p) => { if (live) setPrice(p) })
    return () => { live = false }
  }, [])
  return price
}
