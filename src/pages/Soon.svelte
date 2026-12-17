<script>
  import Icon from '../components/Icon.svelte';
  let { title, icon, stage, text } = $props();
</script>

<div class="page">
  <h1 class="display">{title}</h1>
  <div class="empty glass">
    <Icon name={icon} size={30} />
    <p>{text}</p>
    <small>Arrives in Stage {stage}.</small>
  </div>
</div>

<style>
  .page { padding: var(--s6) var(--s8) var(--s12); display: grid; gap: var(--s5); align-content: start; }
  h1 { font-size: var(--fs-h1); margin: var(--s4) 0 0; }
  .empty { display: grid; justify-items: center; gap: var(--s2); padding: var(--s12); border-radius: 28px; color: var(--text-2); text-align: center; background-color: rgb(255 255 255 / 0.03); }
  .empty p { margin: 0; max-width: 46ch; }
  small { color: var(--text-3); }
</style>
