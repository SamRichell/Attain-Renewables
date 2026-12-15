<template>
  <div class="bg-paper">

    <!-- Header band -->
    <div class="bg-pine text-paper py-16">
      <div class="w-full max-w-screen-xl mx-auto px-6">
        <Eyebrow dark>Free, no-obligation estimate</Eyebrow>
        <h1 class="mt-4 text-4xl md:text-5xl font-semibold tracking-[-0.02em]">Get your quote estimate</h1>
        <p class="mt-4 text-lg text-paper/80 max-w-xl">
          Tell us about your energy needs and receive an instant hardware cost estimate.
        </p>
      </div>
    </div>

    <div class="w-full mx-auto px-6 py-12 md:py-16 max-w-2xl">

      <!-- Step indicator -->
      <ol class="flex items-start mb-10">
        <li v-for="(label, i) in stepLabels" :key="label" class="flex items-start" :class="i < stepLabels.length - 1 ? 'flex-1' : ''">
          <div class="flex flex-col items-center gap-2 w-20 sm:w-28 shrink-0">
            <span
              class="w-7 h-7 rounded-full flex items-center justify-center font-mono text-xs"
              :class="i + 1 === currentStep
                ? 'bg-pine text-paper'
                : i + 1 < currentStep
                  ? 'bg-moss text-white'
                  : 'border border-line text-muted bg-white'"
            >{{ i + 1 }}</span>
            <span
              class="text-xs sm:text-sm text-center leading-tight"
              :class="i + 1 === currentStep ? 'text-ink font-medium' : 'text-muted'"
            >{{ label }}</span>
          </div>
          <span
            v-if="i < stepLabels.length - 1"
            class="flex-1 h-px mt-3.5 -mx-4 sm:-mx-6"
            :class="i + 1 < currentStep ? 'bg-moss' : 'bg-line'"
          ></span>
        </li>
      </ol>

      <!-- ── STEP 1: Contact Details ── -->
      <div v-if="currentStep === 1" class="bg-white border border-line rounded-sm p-6 sm:p-8">
        <h2 class="text-3xl font-semibold tracking-[-0.015em] mb-1">Your contact details</h2>
        <p class="text-muted mb-8">We'll use these to send you your estimate and follow up.</p>

        <div class="space-y-5">

          <!-- Full name -->
          <div>
            <label class="block text-sm font-medium text-ink mb-1.5">
              Full Name <span class="text-red-700">*</span>
            </label>
            <input
              v-model="contact.name"
              type="text"
              placeholder="Jane Smith"
              class="w-full h-11 border rounded-sm px-3 text-ink placeholder:text-muted/60 focus:border-pine transition-colors duration-150"
              :class="errors.name ? 'border-red-700' : 'border-line'"
            />
            <p v-if="errors.name" class="text-sm text-red-700 mt-1.5">{{ errors.name }}</p>
          </div>

          <!-- Phone + country code -->
          <div>
            <label class="block text-sm font-medium text-ink mb-1.5">
              Phone Number <span class="text-red-700">*</span>
            </label>
            <div class="flex gap-2">
              <select
                v-model="contact.countryCode"
                class="h-11 border border-line rounded-sm px-2 text-ink bg-white focus:border-pine transition-colors duration-150 font-mono text-sm w-24 shrink-0"
              >
                <option v-for="c in countryCodes" :key="c.code" :value="c.code">
                  {{ c.code }}
                </option>
              </select>
              <input
                v-model="contact.phone"
                type="tel"
                placeholder="7700 900000"
                class="flex-1 min-w-0 h-11 border rounded-sm px-3 text-ink placeholder:text-muted/60 focus:border-pine transition-colors duration-150"
                :class="errors.phone ? 'border-red-700' : 'border-line'"
              />
            </div>
            <p v-if="errors.phone" class="text-sm text-red-700 mt-1.5">{{ errors.phone }}</p>
          </div>

          <!-- Email -->
          <div>
            <label class="block text-sm font-medium text-ink mb-1.5">
              Email Address <span class="text-red-700">*</span>
            </label>
            <input
              v-model="contact.email"
              type="email"
              placeholder="jane@example.com"
              class="w-full h-11 border rounded-sm px-3 text-ink placeholder:text-muted/60 focus:border-pine transition-colors duration-150"
              :class="errors.email ? 'border-red-700' : 'border-line'"
              @keyup.enter="nextStep"
            />
            <p v-if="errors.email" class="text-sm text-red-700 mt-1.5">{{ errors.email }}</p>
          </div>

          <button
            @click="nextStep"
            class="w-full h-11 px-5 rounded-sm font-medium bg-pine text-paper hover:bg-pine-700 transition-colors duration-150"
          >
            Continue →
          </button>
        </div>
      </div>

      <!-- ── STEP 2: System Requirements ── -->
      <div v-else-if="currentStep === 2" class="space-y-6">
        <div class="bg-white border border-line rounded-sm p-6 sm:p-8">
          <h2 class="text-3xl font-semibold tracking-[-0.015em] mb-1">System requirements</h2>
          <p class="text-muted mb-8">Help us understand your energy needs.</p>

          <div class="space-y-6">

            <!-- Peak power -->
            <div>
              <label class="block text-sm font-medium text-ink mb-1.5">
                Peak Power Required (kW) <span class="text-red-700">*</span>
              </label>
              <input
                v-model.number="system.peakPower"
                type="number" min="0.1" step="0.1" placeholder="e.g. 10"
                class="w-full h-11 border rounded-sm px-3 text-ink placeholder:text-muted/60 focus:border-pine transition-colors duration-150"
                :class="errors.peakPower ? 'border-red-700' : 'border-line'"
              />
              <p class="text-sm text-muted mt-1">Maximum power demand at any one time</p>
              <p v-if="errors.peakPower" class="text-sm text-red-700 mt-1.5">{{ errors.peakPower }}</p>
            </div>

            <!-- Normal load -->
            <div>
              <label class="block text-sm font-medium text-ink mb-1.5">
                Normal Load (kW) <span class="text-red-700">*</span>
              </label>
              <input
                v-model.number="system.normalLoad"
                type="number" min="0.1" step="0.1" placeholder="e.g. 5"
                class="w-full h-11 border rounded-sm px-3 text-ink placeholder:text-muted/60 focus:border-pine transition-colors duration-150"
                :class="errors.normalLoad ? 'border-red-700' : 'border-line'"
              />
              <p class="text-sm text-muted mt-1">Typical continuous power consumption (must be ≤ peak power)</p>
              <p v-if="errors.normalLoad" class="text-sm text-red-700 mt-1.5">{{ errors.normalLoad }}</p>
            </div>

            <!-- Hours per day -->
            <div>
              <label class="block text-sm font-medium text-ink mb-1.5">
                Daily Hours of Operation (h) <span class="text-red-700">*</span>
              </label>
              <input
                v-model.number="system.hoursPerDay"
                type="number" min="1" max="24" step="1" placeholder="e.g. 8"
                class="w-full h-11 border rounded-sm px-3 text-ink placeholder:text-muted/60 focus:border-pine transition-colors duration-150"
                :class="errors.hoursPerDay ? 'border-red-700' : 'border-line'"
              />
              <p class="text-sm text-muted mt-1">How many hours per day will the system operate? (1–24)</p>
              <p v-if="errors.hoursPerDay" class="text-sm text-red-700 mt-1.5">{{ errors.hoursPerDay }}</p>
            </div>

            <!-- Solar yes/no -->
            <div>
              <label class="block text-sm font-medium text-ink mb-3">
                Include Solar Generation? <span class="text-red-700">*</span>
              </label>
              <div class="grid grid-cols-2 gap-3">
                <button
                  @click="system.hasSolar = 'yes'"
                  class="p-4 rounded-sm border text-left transition-colors duration-150"
                  :class="system.hasSolar === 'yes' ? 'border-pine bg-paper' : 'border-line hover:border-ink'"
                >
                  <div class="font-semibold text-ink">Yes</div>
                  <div class="text-sm text-muted mt-0.5">Include solar panels</div>
                </button>
                <button
                  @click="system.hasSolar = 'no'; system.solarKwp = null"
                  class="p-4 rounded-sm border text-left transition-colors duration-150"
                  :class="system.hasSolar === 'no' ? 'border-pine bg-paper' : 'border-line hover:border-ink'"
                >
                  <div class="font-semibold text-ink">No</div>
                  <div class="text-sm text-muted mt-0.5">Storage / grid only</div>
                </button>
              </div>
              <p v-if="errors.hasSolar" class="text-sm text-red-700 mt-1.5">{{ errors.hasSolar }}</p>
            </div>

            <!-- Solar kWp (conditional) -->
            <div v-if="system.hasSolar === 'yes'">
              <label class="block text-sm font-medium text-ink mb-1.5">
                Solar Array Size (kWp) <span class="text-red-700">*</span>
              </label>
              <input
                v-model.number="system.solarKwp"
                type="number" min="0.1" step="0.1" placeholder="e.g. 10"
                class="w-full h-11 border rounded-sm px-3 text-ink placeholder:text-muted/60 focus:border-pine transition-colors duration-150"
                :class="errors.solarKwp ? 'border-red-700' : 'border-line'"
              />
              <p class="text-sm text-muted mt-1">Peak output capacity of your solar array</p>
              <p v-if="errors.solarKwp" class="text-sm text-red-700 mt-1.5">{{ errors.solarKwp }}</p>
            </div>

          </div>
        </div>

        <div class="flex justify-between items-center">
          <button @click="currentStep--" class="text-pine font-medium underline-offset-4 hover:underline">← Back</button>
          <button @click="nextStep" class="h-11 px-5 rounded-sm font-medium bg-pine text-paper hover:bg-pine-700 transition-colors duration-150">
            See Estimate →
          </button>
        </div>
      </div>

      <!-- ── STEP 3: Results ── -->
      <div v-else-if="currentStep === 3" class="space-y-6">
        <div class="bg-white border border-line rounded-sm p-6 sm:p-8">

          <div class="mb-8">
            <h2 class="text-3xl font-semibold tracking-[-0.015em] mb-1">Your hardware estimate</h2>
            <p class="text-muted text-sm">Prepared for {{ contact.name }} · <span class="font-mono">{{ contact.countryCode }} {{ contact.phone }}</span></p>
          </div>

          <!-- Estimate breakdown -->
          <dl class="border border-line mb-6 text-[15px]">
            <div class="flex justify-between gap-4 px-4 py-3 border-b border-line">
              <dt class="text-muted">Peak power</dt>
              <dd class="font-mono text-ink">{{ system.peakPower }} kW</dd>
            </div>
            <div class="flex justify-between gap-4 px-4 py-3 border-b border-line">
              <dt class="text-muted">Normal load</dt>
              <dd class="font-mono text-ink">{{ system.normalLoad }} kW</dd>
            </div>
            <div class="flex justify-between gap-4 px-4 py-3 border-b border-line">
              <dt class="text-muted">Daily operation</dt>
              <dd class="font-mono text-ink">{{ system.hoursPerDay }} h/day</dd>
            </div>
            <div class="flex justify-between gap-4 px-4 py-3 border-b border-line">
              <dt class="text-muted">System type</dt>
              <dd class="text-ink text-right">{{ system.hasSolar === 'yes' ? 'Solar + Storage' : 'Storage / Grid Only' }}</dd>
            </div>
            <div v-if="system.hasSolar === 'yes'" class="flex justify-between gap-4 px-4 py-3 border-b border-line">
              <dt class="text-muted">Solar array</dt>
              <dd class="font-mono text-ink">{{ system.solarKwp }} kWp</dd>
            </div>
            <div v-if="system.hasSolar === 'yes'" class="flex justify-between gap-4 px-4 py-3 border-b border-line">
              <dt class="text-muted">Solar hardware component</dt>
              <dd class="font-mono text-ink">{{ estimate.solarLabel }}</dd>
            </div>
            <div class="flex flex-col sm:flex-row sm:justify-between sm:items-baseline gap-1 px-4 py-4 bg-paper">
              <dt class="font-semibold text-ink">Estimated hardware total</dt>
              <dd class="font-mono text-2xl font-medium text-pine">{{ estimate.label }}</dd>
            </div>
          </dl>

          <!-- Disclaimer -->
          <div class="border-l-2 border-moss bg-paper px-4 py-3 mb-6">
            <p class="text-sm text-ink leading-relaxed">
              <strong>Hardware cost only.</strong> {{ pricing.disclaimer }}
            </p>
          </div>

          <!-- Email placeholder -->
          <button
            disabled
            class="w-full min-h-11 px-5 py-2 rounded-sm font-medium bg-pine text-paper opacity-60 cursor-not-allowed"
          >
            Email this estimate to {{ contact.email }} <span class="text-sm font-normal">(coming soon)</span>
          </button>

        </div>

        <!-- Quick links -->
        <div class="grid sm:grid-cols-2 gap-4">
          <router-link to="/products"
            class="block bg-white border border-line rounded-sm p-5 hover:border-ink transition-colors duration-150">
            <p class="font-semibold text-ink">Browse Products →</p>
            <p class="text-muted text-sm mt-0.5">See full catalogue</p>
          </router-link>
          <router-link to="/about"
            class="block bg-white border border-line rounded-sm p-5 hover:border-ink transition-colors duration-150">
            <p class="font-semibold text-ink">Contact Us →</p>
            <p class="text-muted text-sm mt-0.5">Get a full project quote</p>
          </router-link>
        </div>

        <button @click="startOver" class="text-pine font-medium underline-offset-4 hover:underline py-2">
          ← Start a new estimate
        </button>
      </div>

    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed } from 'vue'
import pricing from '../data/pricingBands.json'
import Eyebrow from '../components/Eyebrow.vue'
 
// ── Steps ──────────────────────────────────────────────────────────────────
const stepLabels = ['Contact details', 'System requirements', 'Your estimate']
const currentStep = ref(1)
 
// ── Country codes ──────────────────────────────────────────────────────────
const countryCodes = [
  { code: '+1' }, { code: '+7' },
  { code: '+20' }, { code: '+27' },
  { code: '+30' }, { code: '+31' },
  { code: '+32' }, { code: '+33' },
  { code: '+34' }, { code: '+39' },
  { code: '+40' }, { code: '+41' },
  { code: '+43' }, { code: '+44' },
  { code: '+45' }, { code: '+46' },
  { code: '+47' }, { code: '+48' },
  { code: '+49' }, { code: '+52' },
  { code: '+55' }, { code: '+61' },
  { code: '+63' }, { code: '+64' },
  { code: '+65' }, { code: '+81' },
  { code: '+82' }, { code: '+86' },
  { code: '+90' }, { code: '+91' },
  { code: '+92' }, { code: '+212' },
  { code: '+234' }, { code: '+254' },
  { code: '+351' }, { code: '+353' },
  { code: '+380' }, { code: '+420' },
  { code: '+971' }, { code: '+972' },
]
 
// ── Form state ─────────────────────────────────────────────────────────────
const contact = reactive({ name: '', countryCode: '+44', phone: '', email: '' })
const system  = reactive({
  peakPower:  null as number | null,
  normalLoad: null as number | null,
  hoursPerDay: null as number | null,
  hasSolar:   '' as 'yes' | 'no' | '',
  solarKwp:   null as number | null,
})
const errors = reactive<Record<string, string>>({})
 
// ── Validation ─────────────────────────────────────────────────────────────
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PHONE_RE = /^\d{7,15}$/
 
function clearErrors() {
  Object.keys(errors).forEach(k => delete errors[k])
}
 
function validateStep1(): boolean {
  clearErrors()
  if (!contact.name.trim() || contact.name.trim().length < 2)
    errors.name = 'Please enter your full name (at least 2 characters).'
  const cleanPhone = contact.phone.replace(/[\s\-().]/g, '')
  if (!cleanPhone || !PHONE_RE.test(cleanPhone))
    errors.phone = 'Please enter a valid phone number (7–15 digits, no country code).'
  if (!contact.email || !EMAIL_RE.test(contact.email))
    errors.email = 'Please enter a valid email address.'
  return Object.keys(errors).length === 0
}
 
function validateStep2(): boolean {
  clearErrors()
  if (!system.peakPower || system.peakPower <= 0)
    errors.peakPower = 'Please enter a valid peak power greater than 0.'
  if (!system.normalLoad || system.normalLoad <= 0)
    errors.normalLoad = 'Please enter a valid normal load greater than 0.'
  else if (system.peakPower && system.normalLoad > system.peakPower)
    errors.normalLoad = 'Normal load cannot exceed peak power.'
  if (!system.hoursPerDay || system.hoursPerDay < 1 || system.hoursPerDay > 24)
    errors.hoursPerDay = 'Please enter a value between 1 and 24 hours.'
  if (!system.hasSolar)
    errors.hasSolar = 'Please select an option.'
  if (system.hasSolar === 'yes' && (!system.solarKwp || system.solarKwp <= 0))
    errors.solarKwp = 'Please enter the solar array size in kWp.'
  return Object.keys(errors).length === 0
}
 
function nextStep() {
  if (currentStep.value === 1 && !validateStep1()) return
  if (currentStep.value === 2 && !validateStep2()) return
  currentStep.value++
}
 
// ── Estimate calculation ───────────────────────────────────────────────────
const estimate = computed(() => {
  if (currentStep.value < 3 || !system.peakPower) return { label: '', solarLabel: '' }
 
  const peak = system.peakPower
  const lastBand  = pricing.peakPowerBands[pricing.peakPowerBands.length - 1]!
  const lastHAdj  = pricing.hoursAdjustments[pricing.hoursAdjustments.length - 1]!
  const lastLfAdj = pricing.loadFactorAdjustments[pricing.loadFactorAdjustments.length - 1]!
 
  const band  = pricing.peakPowerBands.find(b => peak >= b.minKw && peak < b.maxKw) ?? lastBand
  const hours = system.hoursPerDay ?? 8
  const hAdj  = pricing.hoursAdjustments.find(h => hours <= h.maxHours) ?? lastHAdj
  const ratio = (system.normalLoad ?? 0) / peak
  const lfAdj = pricing.loadFactorAdjustments.find(l => ratio <= l.maxRatio) ?? lastLfAdj
 
  let minTotal = band.rangeMin * hAdj.multiplierMin * lfAdj.multiplierMin
  let maxTotal = band.rangeMax * hAdj.multiplierMax * lfAdj.multiplierMax
 
  let solarMin = 0, solarMax = 0
  if (system.hasSolar === 'yes' && system.solarKwp) {
    solarMin = system.solarKwp * pricing.solarAdder.perKwpMin
    solarMax = system.solarKwp * pricing.solarAdder.perKwpMax
    minTotal += solarMin
    maxTotal += solarMax
  }
 
  const fmt = (n: number) => `${pricing.currency}${Math.round(n).toLocaleString()}`
  return {
    label:      `${fmt(minTotal)} – ${fmt(maxTotal)}`,
    solarLabel: system.hasSolar === 'yes' ? `${fmt(solarMin)} – ${fmt(solarMax)}` : '',
  }
})
 
// ── Reset ──────────────────────────────────────────────────────────────────
function startOver() {
  currentStep.value  = 1
  clearErrors()
  contact.name       = ''
  contact.phone      = ''
  contact.email      = ''
  system.peakPower   = null
  system.normalLoad  = null
  system.hoursPerDay = null
  system.hasSolar    = ''
  system.solarKwp    = null
}
</script>