<template>
  <footer class="bg-pine-900 text-paper/80 py-16">
    <div class="w-full max-w-screen-xl mx-auto px-6">
      <div class="grid gap-10 md:grid-cols-2 lg:grid-cols-4">
        <div>
          <img src="/logoWhite.svg" alt="Attain Renewables" class="h-9 w-auto mb-5" />
          <p class="text-[15px] max-w-xs">
            Battery storage, solar and wind equipment supplied direct to UK businesses.
          </p>
        </div>

        <div>
          <h2 :class="headingClass">Contact</h2>
          <ul class="space-y-2 text-[15px]">
            <li><a href="mailto:martin@attainrenewables.com" class="whitespace-nowrap hover:text-white transition-colors duration-150">martin@attainrenewables.com</a></li>
            <li><a href="tel:+447388568711" class="hover:text-white transition-colors duration-150">+44 (0)7388 568711</a></li>
          </ul>
        </div>

        <div>
          <h2 :class="headingClass">Site</h2>
          <ul class="space-y-2 text-[15px]">
            <li><router-link to="/products" class="hover:text-white transition-colors duration-150">Products</router-link></li>
            <li><router-link to="/about" class="hover:text-white transition-colors duration-150">About</router-link></li>
            <li><router-link to="/blog" class="hover:text-white transition-colors duration-150">Blog</router-link></li>
            <li><router-link to="/quote" class="hover:text-white transition-colors duration-150">Get a quote</router-link></li>
          </ul>
        </div>

        <div>
          <h2 :class="headingClass">Company</h2>
          <p class="font-mono text-sm leading-relaxed">
            Hampshire Imports Ltd<br />
            Registered in England<br />
            Company no. 14688270<br />
            VAT no. 435096295
          </p>
        </div>
      </div>

      <div class="border-t border-paper/15 mt-12 pt-6 text-sm">
        &copy; {{ new Date().getFullYear() }} Attain Renewables
      </div>
    </div>
  </footer>
</template>

<script setup lang="ts">
const headingClass = 'font-mono uppercase text-xs tracking-[0.12em] text-paper/50 mb-4'
</script>
