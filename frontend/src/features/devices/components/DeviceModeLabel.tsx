import styles from './DeviceModeLabel.module.css';

export function DeviceModeLabel({ mode, modeName }: { mode: string; modeName: string }) {
  return (
    <span className={styles.mode} data-mode={mode}>
      {modeName}
    </span>
  );
}
