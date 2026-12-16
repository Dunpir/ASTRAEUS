import { beforeEach, describe, expect, it } from 'vitest'
import { EPOCH_START_MS, useAppStore } from '../useAppStore'

describe('useAppStore', () => {
  beforeEach(() => {
    useAppStore.setState({
      simTimeMs: EPOCH_START_MS,
      isPlaying: true,
      speed: 100,
      direction: 1,
      units: 'km',
      colorBlindPalette: false,
    })
  })

  it('advances and reverses simulation clock according to speed and direction', () => {
    useAppStore.getState().advanceSimTime(1.0)
    expect(useAppStore.getState().simTimeMs).toBe(EPOCH_START_MS + 100_000)

    useAppStore.getState().toggleDirection()
    useAppStore.getState().setSpeed(1000)
    useAppStore.getState().advanceSimTime(0.5)
    expect(useAppStore.getState().simTimeMs).toBe(EPOCH_START_MS + 100_000 - 500_000)

    useAppStore.getState().jumpToEpochNow()
    expect(useAppStore.getState().simTimeMs).toBe(EPOCH_START_MS)
  })

  it('toggles layers and accessibility settings', () => {
    const initialDebris = useAppStore.getState().layers.debris
    useAppStore.getState().toggleLayer('debris')
    expect(useAppStore.getState().layers.debris).toBe(!initialDebris)

    useAppStore.getState().setUnits('mi')
    useAppStore.getState().setColorBlindPalette(true)
    useAppStore.getState().setThemeMode('light')
    expect(useAppStore.getState().units).toBe('mi')
    expect(useAppStore.getState().colorBlindPalette).toBe(true)
    expect(useAppStore.getState().themeMode).toBe('light')
    useAppStore.getState().setThemeMode('dark')
    useAppStore.getState().setMajorDebrisOnly(true)
    expect(useAppStore.getState().majorDebrisOnly).toBe(true)
  })

  it('selects, opens inspector, and tracks entity via selectAndTrackObject', () => {
    useAppStore.setState({ selectedObjectId: null, trackingObjectId: null, rightPanelOpen: false })
    useAppStore.getState().selectAndTrackObject('SAT-20580')
    const st = useAppStore.getState()
    expect(st.selectedObjectId).toBe('SAT-20580')
    expect(st.trackingObjectId).toBe('SAT-20580')
    expect(st.rightPanelOpen).toBe(true)
    expect(st.trackFocusNonce).toBeGreaterThan(0)
  })
})
