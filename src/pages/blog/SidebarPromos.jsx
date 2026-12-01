import styles from './BlogPost.module.css'

function SidebarPromos() {
  return (
    <>
      <div className={styles.promoCard}>
        <div className={styles.promoHeading}>
          <span aria-hidden="true">🔥</span>
          Why Choose Our SMS Service?
        </div>
        <ul className={styles.promoList}>
          <li>
            <span className={styles.promoCheck} aria-hidden="true">✓</span>
            Affordable Bulk SMS
          </li>
          <li>
            <span className={styles.promoCheck} aria-hidden="true">✓</span>
            Instant Delivery Reports
          </li>
        </ul>
      </div>
    </>
  )
}

export default SidebarPromos
