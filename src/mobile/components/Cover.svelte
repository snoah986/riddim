<script>
  import Icon from '../../components/Icon.svelte';
  let { src = '', size = 48, radius = 10, icon = 'music' } = $props();
</script>
<span class="cover" style:width="{size}px" style:height="{size}px" style:border-radius="{radius}px">
  {#if src}<img {src} alt="" loading="lazy" />{:else}<Icon name={icon} size={Math.round(size * 0.4)} />{/if}
</span>
