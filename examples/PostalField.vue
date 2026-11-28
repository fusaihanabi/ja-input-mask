<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { attachInputMask } from 'ja-input-mask/dom'
import type { InputMaskController } from 'ja-input-mask/dom'

const input = ref<HTMLInputElement | null>(null)
const raw = ref('')
let controller: InputMaskController | undefined

onMounted(() => {
  if (!input.value) return
  controller = attachInputMask(input.value, {
    mask: { preset: 'postalCode' },
    onChange: ({ rawValue }) => { raw.value = rawValue },
  })
  controller.sync()
})
onBeforeUnmount(() => controller?.detach())
</script>

<template>
  <label>郵便番号 <input ref="input" name="postal" type="text" inputmode="numeric" autocomplete="postal-code"></label>
  <output>{{ raw }}</output>
</template>
