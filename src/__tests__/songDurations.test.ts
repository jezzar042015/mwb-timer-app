import { describe, expect, it } from 'vitest'
import { getSongDurationMinutes } from '../domain/songDurations'

describe('meeting song video durations', () => {
  it('uses the listed run times for imported song numbers', () => {
    expect(getSongDurationMinutes(128)).toBeCloseTo(137 / 60)
    expect(getSongDurationMinutes(139)).toBeCloseTo(207 / 60)
    expect(getSongDurationMinutes(154)).toBeCloseTo(239 / 60)
    expect(getSongDurationMinutes(164)).toBeCloseTo(250 / 60)
  })

  it('returns no catalog duration for an unknown song number', () => {
    expect(getSongDurationMinutes(undefined)).toBeUndefined()
    expect(getSongDurationMinutes(0)).toBeUndefined()
    expect(getSongDurationMinutes(165)).toBeUndefined()
  })
})
