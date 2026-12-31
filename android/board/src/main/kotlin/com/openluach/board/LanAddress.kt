package com.openluach.board

import java.net.Inet4Address
import java.net.InetAddress
import java.net.NetworkInterface

/** L'adresse de la box sur le réseau local. */
object LanAddress {
    /** Les adresses à taper dans le navigateur, la plus probable d'abord. Vide sans réseau. */
    fun all(): List<String> = runCatching {
        NetworkInterface.getNetworkInterfaces().asSequence()
            .filter { it.isUp && !it.isLoopback && !it.isPointToPoint }
            .sortedBy { nic -> PREFERRED.indexOfFirst { nic.name.startsWith(it) }.let { if (it < 0) PREFERRED.size else it } }
            .flatMap { it.inetAddresses.asSequence() }
            .filter { it is Inet4Address && it.isSiteLocalAddress }
            .mapNotNull { it.hostAddress }
            .toList()
    }.getOrDefault(emptyList())

    /** Vrai pour la box elle-même et pour les adresses privées (10.x, 172.16-31.x, 192.168.x) : jamais Internet. */
    fun isLocal(peer: String): Boolean {
        // Une adresse déjà en chiffres : aucune recherche DNS possible.
        val ip = peer.removePrefix("::ffff:")
        if (ip == "::1" || ip == "0:0:0:0:0:0:0:1") return true
        if (!ip.matches(Regex("\\d{1,3}(\\.\\d{1,3}){3}"))) return false
        val address = runCatching { InetAddress.getByName(ip) }.getOrNull() ?: return false
        return address.isLoopbackAddress || address.isSiteLocalAddress
    }

    private val PREFERRED = listOf("eth", "wlan", "en")
}
