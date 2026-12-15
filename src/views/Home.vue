<template>
  <div>

    <!-- Hero -->
    <section class="relative min-h-[620px] h-[88vh] max-h-[860px] overflow-hidden flex flex-col text-paper">
      <video
        ref="heroVideo"
        muted
        loop
        playsinline
        class="absolute inset-0 w-full h-full object-cover"
      >
        <source
          src="https://cdn.attainrenewables.com/videos/hero-bakground2.mp4"
          type="video/mp4"
        />
      </video>
      <div class="absolute inset-0 bg-pine-900/70"></div>
      <div class="absolute inset-0 bg-gradient-to-r from-pine-900/60 to-transparent"></div>

      <div class="relative flex-1 flex items-center w-full max-w-screen-xl mx-auto px-6 pt-[72px]">
        <div class="max-w-2xl">
          <Eyebrow dark>Battery storage · Solar · Wind — supplied direct</Eyebrow>
          <h1 class="mt-5 text-[clamp(2.5rem,5vw,3.75rem)] font-semibold leading-[1.05] tracking-[-0.02em]">
            Battery systems that cut your site's energy costs
          </h1>
          <p class="mt-6 text-lg text-paper/80">
            Supplying top-quality battery energy storage systems, solar panels and wind turbines from trusted global manufacturers.
          </p>
          <div class="mt-9 flex flex-wrap gap-3">
            <AppButton to="/products" on-dark>Explore products</AppButton>
            <AppButton to="/quote" variant="secondary" on-dark>Estimate your savings</AppButton>
          </div>
        </div>
      </div>

      <div class="relative w-full max-w-screen-xl mx-auto px-6">
        <ul class="grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-4 border-t border-paper/20 py-6">
          <li v-for="(stat, i) in stats" :key="stat" class="flex items-baseline gap-3">
            <span class="font-mono text-xs text-moss">{{ String(i + 1).padStart(2, '0') }}</span>
            <span class="text-paper text-[15px]">{{ stat }}</span>
          </li>
        </ul>
      </div>
    </section>

    <!-- What we supply -->
    <section class="py-20 md:py-28 bg-white">
      <div class="w-full max-w-screen-xl mx-auto px-6">
        <Eyebrow>What we supply</Eyebrow>
        <h2 class="mt-4 max-w-2xl text-3xl md:text-4xl font-semibold tracking-[-0.015em]">
          Equipment specified for commercial and site use
        </h2>

        <div class="mt-12 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <article v-for="feature in features" :key="feature.title">
            <img
              :src="feature.image"
              :alt="feature.title"
              class="aspect-[4/3] object-cover w-full"
            />
            <p class="mt-5 font-mono text-xs uppercase tracking-[0.08em] text-moss-700">{{ feature.spec }}</p>
            <h3 class="mt-2 text-xl font-semibold">{{ feature.title }}</h3>
            <p class="mt-2 text-[15px] text-muted">{{ feature.desc }}</p>
          </article>
        </div>

        <p class="mt-12">
          <router-link to="/products" class="text-pine font-medium underline-offset-4 hover:underline">View all products →</router-link>
        </p>
      </div>
    </section>

    <!-- How we work -->
    <section class="py-20 md:py-28 bg-paper">
      <div class="w-full max-w-screen-xl mx-auto px-6 grid gap-12 lg:grid-cols-12">
        <div class="lg:col-span-4">
          <Eyebrow>Why Attain</Eyebrow>
          <h2 class="mt-4 text-3xl md:text-4xl font-semibold tracking-[-0.015em]">How we work</h2>
          <p class="mt-5 text-muted">
            Independent advice and equipment chosen for return on investment, not brand loyalty.
          </p>
        </div>
        <ol class="lg:col-span-7 lg:col-start-6 border-b border-line">
          <li
            v-for="(prop, i) in valueProps"
            :key="prop.title"
            class="border-t border-line py-6 grid grid-cols-[2.5rem_1fr] gap-x-4"
          >
            <span class="font-mono text-sm text-moss-700 pt-1">{{ String(i + 1).padStart(2, '0') }}</span>
            <div>
              <h3 class="text-xl font-semibold">{{ prop.title }}</h3>
              <p class="mt-1 text-muted">{{ prop.desc }}</p>
            </div>
          </li>
        </ol>
      </div>
    </section>

    <!-- About -->
    <section class="py-20 md:py-28 bg-white">
      <div class="w-full max-w-screen-xl mx-auto px-6 grid gap-12 lg:grid-cols-2 lg:gap-20 items-center">
        <img
          src="https://cdn.attainrenewables.com/images/Suzhou.jpg"
          alt="Attain Renewables team or warehouse"
          class="w-full aspect-[4/3] lg:aspect-[4/5] object-cover"
        />
        <div>
          <Eyebrow>About us</Eyebrow>
          <h2 class="mt-4 text-3xl md:text-4xl font-semibold tracking-[-0.015em]">Direct from the manufacturer</h2>
          <p class="mt-5 text-[17px] leading-relaxed text-ink">
            Every component we supply is carefully tested to meet international standards
            and backed by comprehensive warranties. We work directly with manufacturers
            to cut costs and pass the savings on to you.
          </p>
          <p class="mt-8 font-mono text-sm text-muted flex flex-wrap gap-x-4 gap-y-1">
            <span>Est. 2022</span>
            <span aria-hidden="true">·</span>
            <span>UK · China · EU · South America</span>
          </p>
          <p class="mt-8">
            <router-link to="/about" class="text-pine font-medium underline-offset-4 hover:underline">About Attain →</router-link>
          </p>
        </div>
      </div>
    </section>

    <!-- Call to action -->
    <section class="py-20 md:py-28 bg-pine text-paper">
      <div class="w-full max-w-screen-xl mx-auto px-6 grid gap-10 lg:grid-cols-12 lg:items-center">
        <div class="lg:col-span-7">
          <h2 class="text-3xl md:text-4xl font-semibold tracking-[-0.015em]">
            Find out what a battery system could save your site
          </h2>
          <p class="mt-4 text-lg text-paper/80">Get a free consultation and a tailored quote.</p>
        </div>
        <div class="lg:col-span-5 lg:justify-self-end flex flex-wrap gap-3">
          <AppButton to="/quote" on-dark>Get a quote</AppButton>
          <AppButton href="tel:+447388568711" variant="secondary" on-dark>Call +44 (0)7388 568711</AppButton>
        </div>
      </div>
    </section>

  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import AppButton from '../components/AppButton.vue'
import Eyebrow from '../components/Eyebrow.vue'

// Only autoplay the hero video when the visitor has not asked for reduced motion
const heroVideo = ref(null)
onMounted(() => {
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    heroVideo.value?.play()?.catch(() => {})
  }
})

// ── Data ───────────────────────────────────────────────────────────────────
const stats = [
  'Reduce diesel consumption',
  'Load-shift to off-peak grid charges',
  'Use solar energy',
  'Hybrid systems',
]

const features = [
  {
    title: 'Premium and custom solar panels',
    spec: 'CE / UKCA / MCS',
    desc: 'CE/UKCA and MCS solar PV in standard or custom sizes delivered in bulk direct to you from China',
    image: 'https://cdn.attainrenewables.com/images/SolarPanels.jpg',
  },
  {
    title: 'Mobile batteries for site use',
    spec: '30–100 kWh',
    desc: 'Rugged, all-in-one batteries for construction, recycling, quarry and mobile uses - typically 30-100kWh',
    image: 'https://cdn.attainrenewables.com/images/SitePower.png',
  },
  {
    title: 'Static all-in-one BESS',
    spec: '200–5,000 kWh',
    desc: 'For general commercial and industrial uses where a fixed system is appropriate - typically 200-5000kWh',
    image: 'https://cdn.attainrenewables.com/images/Batteries.jpg',
  },
  {
    title: 'System design and optimisation',
    spec: 'Simulation-led',
    desc: 'With our partners we assess what you need, design & manage the optimal system using simulation technology developed for power management in F1',
    image: 'https://cdn.attainrenewables.com/images/f1.jpg',
  },
]

const valueProps = [
  {
    title: 'Accessible and friendly',
    desc: 'Real people, real advice. Give us a call and speak directly with our team.',
  },
  {
    title: 'Cost savings and ROI first',
    desc: 'Every recommendation is driven by what delivers measurable returns for your business.',
  },
  {
    title: 'Manufacturer-independent',
    desc: 'We are not tied to any single brand, so you always get the best-fit product for your needs.',
  },
  {
    title: 'Built for site work',
    desc: 'Rugged, field-ready products designed for the demands of construction and industrial sites.',
  },
  {
    title: 'Modelling and efficiency assessments',
    desc: 'We model your energy profile and assess system efficiency before you commit to a purchase.',
  },
]
</script>
