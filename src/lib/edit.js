import { createContext, useContext } from 'react'

// Whether the add, edit and delete controls are on show. Off by default and after every reload: the
// site is mostly read, and changes mostly arrive through the API or the AI handoff.
export const EditContext = createContext(false)
export const useEditing = () => useContext(EditContext)
