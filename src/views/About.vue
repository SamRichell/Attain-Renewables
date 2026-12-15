<template>
  <div>
    <section class="bg-paper py-16">
      <div class="w-full max-w-screen-xl mx-auto px-6">
        <Eyebrow>About</Eyebrow>
        <h1 class="mt-4 max-w-3xl text-4xl md:text-5xl font-semibold tracking-[-0.02em]">A family business putting customers first.</h1>
      </div>
    </section>

    <section class="py-16 md:py-20">
      <div class="w-full max-w-screen-xl mx-auto px-6 grid gap-12 lg:grid-cols-12">
        <div class="lg:col-span-6 space-y-6 text-[17px] leading-relaxed text-ink">
          <p>
            We are a family business based in the UK, China, EU and South
            America specialising in importing renewable energy systems,
            components and low energy products from China.
          </p>
          <p>
            Language, business, and cultural difficulties of sourcing and
            importing from China can be quite a barrier - which is why we do it
            for you! We make the link to China's suppliers and factories and we
            bring the products to you.
          </p>
        </div>

        <aside class="lg:col-span-5 lg:col-start-8 self-start border border-line p-6">
          <h2 class="text-xl font-semibold">Contact</h2>
          <ul class="mt-4 space-y-2">
            <li><a href="mailto:martin@attainrenewables.com" class="whitespace-nowrap text-pine font-medium underline-offset-4 hover:underline">martin@attainrenewables.com</a></li>
            <li><a href="tel:+447388568711" class="text-pine font-medium underline-offset-4 hover:underline">+44 (0)7388 568711</a></li>
          </ul>
          <hr class="my-6 border-line" />
          <h2 class="text-xl font-semibold">Company</h2>
          <p class="mt-4 font-mono text-sm leading-relaxed">
            Hampshire Imports Ltd<br />
            Registered in England<br />
            Company no: 14688270<br />
            VAT no: 435096295
          </p>
        </aside>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import Eyebrow from '../components/Eyebrow.vue'
</script>
