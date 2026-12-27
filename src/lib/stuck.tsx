import { Component, type ReactNode } from 'react'
import { CircleAlert } from 'lucide-react'
import { Button, Empty } from '../family'
const again = () => { const f = (window as { paAgain?: () => void }).paAgain; if (f) f(); else location.reload() }
export const Stuck = ({ title, text }: { title: string; text: string }) => <main className="pa-signin"><Empty icon={CircleAlert} title={title} text={text}><Button kind="main" onClick={again}>Try again</Button></Empty></main>
/** A fault in one page, or a part that did not load, never leaves an empty screen. */
export class Guard extends Component<{ children: ReactNode }, { fault: Error | null }> {
  state = { fault: null as Error | null }
  static getDerivedStateFromError(fault: Error) { return { fault } }
  render() { const f = this.state.fault; return f ? <Stuck title="Something went wrong" text={/import|chunk|module|fetch/i.test(f.message) ? 'A part of the app did not load. It may have been updated. Your work on this device is still there.' : 'This page has a fault. Your work on this device is still there.'} /> : this.props.children }
}
